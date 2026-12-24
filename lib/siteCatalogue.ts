/**
 * The diver's own dive sites: one entry per site, built from the log. Spellings that differ only in
 * case, accents, spaces or punctuation ("Koparki", "koparki ", "Kopárki") are one site; other names
 * for the same place are merged by the diver (renameSite in the store), which rewrites the dives.
 */

import { analyzeRecord, chronological, cleanLife, type DiveRecord, effectiveDive } from "./record";
import type { TripPlan } from "./trip";
import type { Kit, Water } from "./kit";

/** What makes two spellings one site. */
export function siteKey(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/ł/g, "l")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export interface SiteDive {
  id: string;
  seq: number;
  start: string | null;
  maxDepthM: number;
  durationMin: number;
  score: number | null;
}

export interface SiteEntry {
  key: string;
  /** The spelling used most (the latest on a tie). */
  name: string;
  /** Every spelling in the log, the name first. */
  spellings: string[];
  location: string | null;
  water: Water | null;
  dives: SiteDive[];
  deepestM: number;
  lastStart: string | null;
  /** A map search for the site, on OpenStreetMap. */
  mapUrl: string;
  /** The diver's stars for the site, the average of the dives rated; null when none is. */
  stars: number | null;
  /** How many dives said they'd go back, and how many said not. */
  wouldReturn: { yes: number; no: number };
  /** The dive centres it was dived with. */
  centres: string[];
  /** Where it is: saved in the kit, else from a trip's site or card of the same name; null when unknown. */
  position: { lat: number; lng: number; from: "kit" | "trip" } | null;
  /** What was seen there, the most seen first, with on how many dives. */
  life: { name: string; dives: number }[];
  /** The photo links of its dives, the latest dive first. */
  photos: { url: string; caption?: string; diveId: string; seq: number }[];
}

/** The sites in the log, the most recently dived first; dives without a site are left out. */
export function siteCatalogue(records: DiveRecord[], kit?: Kit, trips: TripPlan[] = []): SiteEntry[] {
  const groups = new Map<string, { names: Map<string, number>; locations: Map<string, number>; dives: SiteDive[]; records: DiveRecord[] }>();
  chronological(records).forEach((r, i) => {
    const dive = effectiveDive(r);
    const name = dive.site?.trim();
    if (!name) return;
    const key = siteKey(name);
    if (!key) return;
    const g = groups.get(key) ?? { names: new Map<string, number>(), locations: new Map<string, number>(), dives: [] as SiteDive[], records: [] as DiveRecord[] };
    groups.set(key, g);
    g.names.set(name, (g.names.get(name) ?? 0) + 1);
    g.records.push(r);
    const location = dive.location?.trim();
    if (location) g.locations.set(location, (g.locations.get(location) ?? 0) + 1);
    g.dives.push({ id: r.id, seq: i + 1, start: dive.start, maxDepthM: dive.maxDepthM, durationMin: dive.durationS / 60, score: analyzeRecord(r).metrics.score });
  });
  // The most used; Map keeps insertion order, so `>=` makes the latest win a tie.
  const most = (counts: Map<string, number>) => {
    let best: string | null = null;
    let n = 0;
    for (const [value, count] of counts) if (count >= n) [best, n] = [value, count];
    return best;
  };
  const entries = [...groups].map(([key, g]): SiteEntry => {
    const name = most(g.names)!;
    const location = most(g.locations);
    const water = kit?.sites.find((s) => siteKey(s.name) === key)?.water ?? null;
    const starts = g.dives.map((d) => d.start).filter((s): s is string => !!s).sort();
    return {
      key,
      name,
      spellings: [name, ...[...g.names.keys()].filter((n) => n !== name)],
      location,
      water,
      dives: g.dives,
      deepestM: Math.max(...g.dives.map((d) => d.maxDepthM)),
      lastStart: starts.length ? starts[starts.length - 1] : null,
      mapUrl: `https://www.openstreetmap.org/search?query=${encodeURIComponent([name, location].filter(Boolean).join(", "))}`,
      ...ratings(g.records),
      position: positionOf(key, kit, trips),
      life: lifeSeen(g.records),
      photos: g.records
        .flatMap((r, i) => (r.details.photos ?? []).map((p) => ({ ...p, diveId: r.id, seq: g.dives[i].seq })))
        .reverse(),
    };
  });
  return entries.sort((a, b) => (b.lastStart ?? "").localeCompare(a.lastStart ?? "") || a.name.localeCompare(b.name));
}

function positionOf(key: string, kit: Kit | undefined, trips: TripPlan[]): SiteEntry["position"] {
  const saved = kit?.sitePositions?.find((p) => siteKey(p.name) === key);
  if (saved) return { lat: saved.lat, lng: saved.lng, from: "kit" };
  for (const t of trips) {
    const found = [...(t.sites ?? []), ...t.dives.map((d) => ({ name: d.site, lat: d.lat, lng: d.lng }))].find(
      (s) => s.name && siteKey(s.name) === key && typeof s.lat === "number" && typeof s.lng === "number",
    );
    if (found) return { lat: found.lat!, lng: found.lng!, from: "trip" };
  }
  return null;
}

/** Species seen over the dives, by name (any case), the most seen first. */
export function lifeSeen(records: DiveRecord[]): { name: string; dives: number }[] {
  const counts = new Map<string, { name: string; dives: number }>();
  for (const r of records)
    for (const name of cleanLife(r.details.marineLife ?? [])) {
      const k = name.toLowerCase();
      const c = counts.get(k) ?? { name, dives: 0 };
      c.dives++;
      counts.set(k, c);
    }
  return [...counts.values()].sort((a, b) => b.dives - a.dives || a.name.localeCompare(b.name));
}

/**
 * Species to suggest on a dive: those seen at the same site first, then the rest of the log, each
 * most seen first; the ones already on the dive are left out.
 */
export function lifeSuggestions(record: DiveRecord, records: DiveRecord[]): string[] {
  const key = siteKey(effectiveDive(record).site ?? "");
  const here = lifeSeen(records.filter((r) => key && siteKey(effectiveDive(r).site ?? "") === key));
  const on = new Set((record.details.marineLife ?? []).map((n) => n.toLowerCase()));
  const out: string[] = [];
  for (const { name } of [...here, ...lifeSeen(records)]) {
    const k = name.toLowerCase();
    if (!on.has(k) && !out.some((o) => o.toLowerCase() === k)) out.push(name);
  }
  return out;
}

function ratings(records: DiveRecord[]): Pick<SiteEntry, "stars" | "wouldReturn" | "centres"> {
  const stars = records.flatMap((r) => (r.details.siteStars ? [r.details.siteStars] : []));
  return {
    stars: stars.length ? Math.round((stars.reduce((s, n) => s + n, 0) / stars.length) * 10) / 10 : null,
    wouldReturn: { yes: records.filter((r) => r.details.wouldReturn === "yes").length, no: records.filter((r) => r.details.wouldReturn === "no").length },
    centres: [...new Set(records.flatMap((r) => (r.details.centre?.trim() ? [r.details.centre.trim()] : [])))],
  };
}

/** The dives a rename touches: every dive whose site is one of `from` (by key), and isn't `to` already. */
export function divesToRename(records: DiveRecord[], from: string[], to: string): string[] {
  const keys = new Set(from.map(siteKey));
  return records.filter((r) => {
    const site = effectiveDive(r).site?.trim();
    return !!site && keys.has(siteKey(site)) && site !== to;
  }).map((r) => r.id);
}
