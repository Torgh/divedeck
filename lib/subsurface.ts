/**
 * Subsurface's own logbook format (.ssrf, or .xml with a <divelog> root): dives with their profile,
 * cylinders, gas switches and sites (with GPS). Units in the file are always metric:
 * "30.5 m", "45:30 min", "24.0 C", "200.0 bar", "12.0 l", "32.0%".
 */

import type { Dive, GasMix, Sample, Tank } from "./dive";
import { decodeXml, UddfParseError } from "./uddf";
import { findAll, findText, iter, parseXml, XmlError, type XmlElement } from "./xml";

const num = (text: string | undefined): number | null => {
  const n = text ? parseFloat(text) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** "45:30 min", "0:10 min", "1:02:03" or "90 s" as seconds. */
export function ssDuration(text: string | undefined): number | null {
  if (!text) return null;
  const t = text.trim().replace(/\s*min$/, "");
  if (/^\d+(\.\d+)?\s*s$/.test(t)) return parseFloat(t);
  const parts = t.split(":").map(Number);
  if (!parts.length || parts.some((p) => !Number.isFinite(p))) return null;
  return parts.reduce((s, p) => s * 60 + p, 0);
}

/** The XML's root, when it is a Subsurface logbook. */
export function subsurfaceRoot(data: string | Uint8Array): XmlElement | null {
  const text = typeof data === "string" ? data : decodeXml(data);
  try {
    const root = parseXml(text);
    return root.tag.toLowerCase() === "divelog" ? root : null;
  } catch (error) {
    if (error instanceof XmlError) return null;
    throw error;
  }
}

export interface SubsurfaceSite {
  name: string;
  location: string | null;
  lat: number | null;
  lng: number | null;
}

function sites(root: XmlElement): Map<string, SubsurfaceSite> {
  const out = new Map<string, SubsurfaceSite>();
  for (const site of iter(root, "site")) {
    const id = site.attrs.uuid?.trim();
    const name = site.attrs.name?.trim();
    if (!id || !name) continue;
    const gps = site.attrs.gps?.trim();
    const [lat, lng] = gps ? gps.split(/\s+/).map(Number) : [NaN, NaN];
    const geo = findAll(site, "geo").map((g) => g.attrs.value).filter(Boolean);
    out.set(id.replace(/^0+/, ""), { name, location: geo.length ? geo.reverse().join(", ") : null, lat: Number.isFinite(lat) ? lat : null, lng: Number.isFinite(lng) ? lng : null });
  }
  return out;
}

/** The sites of a Subsurface logbook with their GPS position, for the map. */
export function subsurfaceSites(data: string | Uint8Array): SubsurfaceSite[] {
  const root = subsurfaceRoot(data);
  return root ? [...sites(root).values()] : [];
}

/** The GPS positions in a Subsurface logbook of sites that have none yet (`known`); none in any other file. */
export function newPositions(data: Uint8Array, known: { name: string }[] = []): { name: string; lat: number; lng: number }[] {
  if (!/<divelog[\s>]/i.test(new TextDecoder().decode(data.slice(0, 4096)))) return [];
  const there = new Set(known.map((p) => p.name.trim().toLowerCase()));
  return subsurfaceSites(data).flatMap((s) => (s.lat !== null && s.lng !== null && !there.has(s.name.toLowerCase()) ? [{ name: s.name, lat: s.lat, lng: s.lng }] : []));
}

/** The dives of a Subsurface logbook. Throws UddfParseError when it isn't one or has no dives. */
export function parseSubsurface(data: string | Uint8Array): Dive[] {
  const root = subsurfaceRoot(data);
  if (!root) throw new UddfParseError("Not a Subsurface logbook (expected a <divelog> root).");
  const siteOf = sites(root);
  const dives = [...iter(root, "dive")].map((el, i) => parseDive(el, i, siteOf));
  if (!dives.length) throw new UddfParseError("The Subsurface logbook has no dives.");
  return dives;
}

function parseDive(el: XmlElement, index: number, siteOf: Map<string, SubsurfaceSite>): Dive {
  const a = el.attrs;
  const time = (a.time ?? "00:00:00").trim();
  const start = a.date ? `${a.date.trim()}T${time.length === 5 ? `${time}:00` : time}` : null;
  const site = a.divesiteid ? siteOf.get(a.divesiteid.trim().replace(/^0+/, "")) : undefined;
  const legacyLocation = findText(el, "location");

  const mixes: Record<string, GasMix> = {};
  const tanks: Tank[] = findAll(el, "cylinder").map((c, n) => {
    const o2 = num(c.attrs.o2);
    const he = num(c.attrs.he);
    const id = `mix${n + 1}`;
    mixes[id] = { id, name: id, o2: o2 !== null ? o2 / 100 : 0.21, he: he !== null ? he / 100 : 0 };
    return { id: `tank${n + 1}`, mixId: id, volumeL: num(c.attrs.size) || null, startBar: num(c.attrs.start), endBar: num(c.attrs.end) };
  });

  const dc = findAll(el, "divecomputer")[0] ?? el;
  const switches = findAll(dc, "event")
    .filter((e) => e.attrs.name === "gaschange" && e.attrs.cylinder !== undefined)
    .map((e) => ({ timeS: ssDuration(e.attrs.time) ?? 0, mix: `mix${Number(e.attrs.cylinder) + 1}` }))
    .sort((x, y) => x.timeS - y.timeS);
  const samples: Sample[] = findAll(dc, "sample").flatMap((s) => {
    const timeS = ssDuration(s.attrs.time);
    const depthM = num(s.attrs.depth);
    if (timeS === null || depthM === null) return [];
    return [
      {
        timeS,
        depthM,
        tempC: num(s.attrs.temp),
        pressureBar: num(s.attrs.pressure),
        tankRef: null,
        mixRef: null,
        ppo2: num(s.attrs.po2),
        cns: num(s.attrs.cns),
        ndlS: ssDuration(s.attrs.ndl),
        decoDepthM: num(s.attrs.stopdepth) || null,
        alarms: [],
      },
    ];
  });
  if (samples.length && tanks.length) {
    samples[0].mixRef = "mix1";
    for (const sw of switches) {
      const at = samples.find((x) => x.timeS >= sw.timeS);
      if (at && at !== samples[0]) at.mixRef = sw.mix;
    }
  }
  const depth = findAll(dc, "depth")[0];
  const temps = samples.map((s) => s.tempC).filter((t): t is number => t !== null);
  const water = num(findAll(dc, "temperature")[0]?.attrs.water);
  if (water !== null) temps.push(water);
  const durationS = ssDuration(a.duration) ?? samples.at(-1)?.timeS ?? 0;
  const maxDepthM = num(depth?.attrs.max) ?? (samples.length ? Math.max(...samples.map((s) => s.depthM)) : 0);
  const buddy = findText(el, "buddy");
  const notes = [findText(el, "notes"), buddy ? `Buddy: ${buddy}` : null].filter(Boolean).join("\n") || null;
  return {
    uddfId: `subsurface-${a.number ?? index + 1}`,
    number: a.number ? Number(a.number) : null,
    start,
    site: site?.name ?? legacyLocation ?? null,
    location: site?.location ?? null,
    maxDepthM,
    durationS,
    minTempC: temps.length ? Math.min(...temps) : null,
    notes,
    gasMixes: mixes,
    tanks,
    samples,
    computer: dc.attrs.model ?? null,
    ...(samples.length ? {} : { manual: true as const }),
  };
}
