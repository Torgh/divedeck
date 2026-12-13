/**
 * The dive log for other programs: a CSV table for a spreadsheet, and one UDDF file with every
 * dive and its profile for other dive logs (Subsurface, MacDive, Diving Log…). DiveDeck reads its
 * own UDDF back: the same dives, the same ids.
 */

import { gasLabel } from "./dive";
import { analyzeRecord, chronological, type DiveRecord, effectiveDive } from "./record";

const round = (v: number | null | undefined, digits = 1) => (v === null || v === undefined ? "" : String(Math.round(v * 10 ** digits) / 10 ** digits));

/** A CSV cell: quoted when it holds a comma, a quote or a line break. A leading = + - @ is escaped so a spreadsheet doesn't run it. */
function cell(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text) && !/^-?\d/.test(text)) text = `'${text}`;
  return /[",\r\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const CSV_COLUMNS = [
  "number", "date", "time", "site", "location", "buddy", "max_depth_m", "avg_depth_m", "duration_min", "min_temp_c",
  "gas", "tank_l", "start_bar", "end_bar", "rmv_l_min", "score", "lead_kg", "weighting", "by_hand", "left_out_of_stats", "notes", "id",
] as const;

/** One row per dive, oldest first, metric units, for a spreadsheet. */
export function logCsv(records: DiveRecord[]): string {
  const rows = chronological(records).map((r, i) => {
    const dive = effectiveDive(r);
    const { metrics } = analyzeRecord(r);
    const tank = dive.tanks[0];
    const mix = tank?.mixId ? dive.gasMixes[tank.mixId] : undefined;
    const row: Record<(typeof CSV_COLUMNS)[number], string | number | null | undefined> = {
      number: i + 1,
      date: dive.start?.slice(0, 10),
      time: dive.start?.slice(11, 16),
      site: dive.site,
      location: dive.location,
      buddy: r.details.buddy,
      max_depth_m: round(dive.maxDepthM),
      avg_depth_m: round(metrics.avgDepthM),
      duration_min: round(dive.durationS / 60),
      min_temp_c: round(dive.minTempC),
      gas: mix ? gasLabel(mix) : "",
      tank_l: round(tank?.volumeL),
      start_bar: round(tank?.startBar, 0),
      end_bar: round(tank?.endBar, 0),
      rmv_l_min: round(metrics.rmvLMin),
      score: metrics.score,
      lead_kg: round(r.details.ballastKg),
      weighting: r.details.weighting,
      by_hand: dive.manual ? "yes" : "",
      left_out_of_stats: r.details.leaveOut ? "yes" : "",
      notes: dive.notes,
      id: r.id,
    };
    return CSV_COLUMNS.map((c) => cell(row[c])).join(",");
  });
  // The byte order mark makes Excel read the file as UTF-8 (Polish and Spanish letters).
  return "﻿" + [CSV_COLUMNS.join(","), ...rows].join("\r\n") + "\r\n";
}

const xml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const tag = (name: string, value: string | number | null | undefined) => (value === null || value === undefined || value === "" ? "" : `<${name}>${typeof value === "string" ? xml(value) : value}</${name}>`);
const num = (v: number, digits = 3) => String(Math.round(v * 10 ** digits) / 10 ** digits);
const kelvin = (c: number | null) => (c === null ? null : num(c + 273.15, 2));
const pascal = (bar: number | null) => (bar === null ? null : Math.round(bar * 100_000));
/** UDDF ids are XML ids: they start with a letter. */
const ref = (prefix: string, id: string) => `${prefix}_${id.replace(/[^A-Za-z0-9_.-]/g, "_")}`;

/** Every dive in one UDDF 3.2 file, with its profile, gases, tanks, site and what was filled in. */
export function logUddf(records: DiveRecord[], now: string): string {
  const dives = chronological(records).map((r) => ({ r, dive: effectiveDive(r) }));
  const mixes = new Map<string, { name: string; o2: number; he: number }>();
  const sites = new Map<string, { name: string; location: string | null }>();
  for (const { r, dive } of dives) {
    for (const [id, mix] of Object.entries(dive.gasMixes)) mixes.set(ref("mix", `${r.id}_${id}`), { name: mix.name, o2: mix.o2, he: mix.he });
    if (dive.site) sites.set(ref("site", `${dive.site}|${dive.location ?? ""}`), { name: dive.site, location: dive.location });
  }
  const out: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<uddf xmlns="http://www.streit.cc/uddf/3.2/" version="3.2.0">',
    `<generator><name>DiveDeck</name><type>logbook</type><datetime>${now.slice(0, 19)}</datetime></generator>`,
    "<gasdefinitions>",
    ...[...mixes].map(([id, m]) => `<mix id="${id}">${tag("name", m.name)}<o2>${num(m.o2)}</o2><he>${num(m.he)}</he></mix>`),
    "</gasdefinitions>",
    "<divesite>",
    ...[...sites].map(([id, s]) => `<site id="${id}">${tag("name", s.name)}${s.location ? `<geography>${tag("location", s.location)}</geography>` : ""}</site>`),
    "</divesite>",
    "<profiledata><repetitiongroup>",
  ];
  dives.forEach(({ r, dive }, i) => {
    const mixRef = (id: string | null) => (id && Object.hasOwn(dive.gasMixes, id) ? ref("mix", `${r.id}_${id}`) : null);
    const tankRef = (id: string) => ref("tank", `${r.id}_${id}`);
    const site = dive.site ? ref("site", `${dive.site}|${dive.location ?? ""}`) : null;
    out.push(`<dive id="${ref("dive", r.id)}">`);
    out.push(
      "<informationbeforedive>" +
        `<divenumber>${i + 1}</divenumber>` +
        (dive.start ? `<datetime>${dive.start.slice(0, 19)}</datetime>` : "") +
        (site ? `<link ref="${site}"/>` : "") +
        "</informationbeforedive>",
    );
    for (const t of dive.tanks) {
      const mix = mixRef(t.mixId);
      out.push(
        `<tankdata id="${tankRef(t.id)}">` +
          (mix ? `<link ref="${mix}"/>` : "") +
          (t.volumeL !== null ? `<tankvolume>${num(t.volumeL / 1000, 4)}</tankvolume>` : "") +
          tag("tankpressurebegin", pascal(t.startBar)) +
          tag("tankpressureend", pascal(t.endBar)) +
          "</tankdata>",
      );
    }
    if (dive.samples.length) {
      out.push("<samples>");
      for (const s of dive.samples) {
        const mix = mixRef(s.mixRef);
        out.push(
          "<waypoint>" +
            `<divetime>${num(s.timeS, 1)}</divetime><depth>${num(s.depthM, 2)}</depth>` +
            tag("temperature", kelvin(s.tempC)) +
            (s.pressureBar !== null ? `<tankpressure${s.tankRef ? ` ref="${tankRef(s.tankRef)}"` : ""}>${pascal(s.pressureBar)}</tankpressure>` : "") +
            (mix ? `<switchmix ref="${mix}"/>` : "") +
            tag("calculatedpo2", s.ppo2 === null ? null : num(s.ppo2, 2)) +
            tag("cns", s.cns === null ? null : num(s.cns, 1)) +
            tag("nodecotime", s.ndlS) +
            (s.decoDepthM !== null ? `<decostop kind="mandatory" decodepth="${num(s.decoDepthM, 1)}"/>` : "") +
            s.alarms.map((a) => tag("alarm", a)).join("") +
            "</waypoint>",
        );
      }
      out.push("</samples>");
    }
    const notes = [dive.notes, r.details.buddy ? `Buddy: ${r.details.buddy}` : null].filter(Boolean).join("\n");
    out.push(
      "<informationafterdive>" +
        `<greatestdepth>${num(dive.maxDepthM, 2)}</greatestdepth>` +
        `<diveduration>${Math.round(dive.durationS)}</diveduration>` +
        tag("lowesttemperature", kelvin(dive.minTempC)) +
        (notes ? `<notes>${tag("para", notes)}</notes>` : "") +
        "</informationafterdive>",
    );
    out.push("</dive>");
  });
  out.push("</repetitiongroup></profiledata>", "</uddf>");
  return out.join("\n") + "\n";
}

export function exportName(kind: "csv" | "uddf", now: string): string {
  return `divedeck-log-${now.slice(0, 10)}.${kind}`;
}
