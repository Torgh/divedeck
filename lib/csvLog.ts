/**
 * A dive log as a spreadsheet (CSV): a paper logbook typed in, or another app's export (Subsurface's
 * dive list, MacDive, Diving Log…). Columns are found by their header, in English or Polish; the
 * unit in brackets ("maxdepth (m)") is read as metric. Each row is a dive without a profile.
 */

import type { Dive } from "./dive";
import { UddfParseError } from "./uddf";

type Field = "date" | "time" | "maxDepth" | "avgDepth" | "duration" | "site" | "location" | "buddy" | "notes" | "tank" | "startBar" | "endBar" | "o2" | "he" | "temp" | "number";

const HEADERS: Record<Field, string[]> = {
  date: ["date", "data", "dive date"],
  time: ["time", "start time", "godzina", "czas rozpoczęcia", "start"],
  maxDepth: ["max depth", "maxdepth", "depth", "maximum depth", "głębokość", "glebokosc", "max głębokość", "głębokość max"],
  avgDepth: ["avg depth", "avgdepth", "average depth", "mean depth", "średnia głębokość"],
  duration: ["duration", "dive time", "bottom time", "minutes", "czas", "czas nurkowania"],
  site: ["site", "dive site", "divesite", "location name", "miejsce", "miejsce nurkowe"],
  location: ["location", "country", "region", "lokalizacja", "kraj"],
  buddy: ["buddy", "partner"],
  notes: ["notes", "note", "comments", "uwagi", "notatki"],
  tank: ["cylinder size", "tank", "tank size", "butla", "pojemność butli"],
  startBar: ["startpressure", "start pressure", "start bar", "ciśnienie start", "ciśnienie początkowe"],
  endBar: ["endpressure", "end pressure", "end bar", "ciśnienie koniec", "ciśnienie końcowe"],
  o2: ["o2", "o2 %", "oxygen", "nitrox", "tlen"],
  he: ["he", "helium", "hel"],
  temp: ["watertemp", "water temp", "water temperature", "temperature", "temp", "temperatura wody", "temperatura"],
  number: ["dive number", "dive #", "#", "number", "nr", "numer"],
};

/** Splits CSV text into rows of cells, quotes handled; the delimiter is the header's most used of , ; and tab. */
export function csvRows(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = [",", ";", "\t"].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delimiter) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows.filter((r) => r.some((x) => x.trim()));
}

const clean = (h: string) => h.toLowerCase().replace(/\(.*?\)|\[.*?\]/g, "").replace(/\s+/g, " ").trim();

const number = (text: string | undefined): number | null => {
  const t = text?.trim().replace(",", ".").replace(/[^\d.+-]/g, "");
  const n = t ? Number(t) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** "2024-05-01", "01.05.2024", "01/05/2024" (day first) as YYYY-MM-DD. */
export function csvDate(text: string): string | null {
  const t = text.trim();
  let m = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/.exec(t);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = /^(\d{1,2})[-./](\d{1,2})[-./](\d{4})/.exec(t);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

/** Minutes: "45", "45.5", "45:30" (min:s), "0:45" or "1:05" (h:min, as no dive is under six minutes), "1:05:00". */
export function csvMinutes(text: string): number | null {
  const t = text.trim().replace(/\s*min$/i, "");
  const parts = t.split(":").map(Number);
  if (parts.some((p) => !Number.isFinite(p))) return null;
  if (parts.length === 3) return parts[0] * 60 + parts[1] + parts[2] / 60;
  if (parts.length === 2) return parts[0] <= 5 ? parts[0] * 60 + parts[1] : parts[0] + parts[1] / 60;
  return number(t);
}

/** True when the text looks like a dive log table: a header with a date, a depth and a time. */
export function looksLikeCsvLog(text: string): boolean {
  const header = csvRows(text.slice(0, 2000))[0]?.map(clean) ?? [];
  const has = (f: Field) => header.some((h) => HEADERS[f].includes(h));
  return has("date") && has("maxDepth") && has("duration");
}

/** The dives in a CSV log. Rows without a date, a depth or a time are skipped and counted. */
export function parseCsvLog(text: string): { dives: Dive[]; skipped: number } {
  const [header, ...rows] = csvRows(text.replace(/^﻿/, ""));
  if (!header) throw new UddfParseError("The CSV file is empty.");
  const names = header.map(clean);
  const col = Object.fromEntries((Object.keys(HEADERS) as Field[]).map((f) => [f, names.findIndex((h) => HEADERS[f].includes(h))])) as Record<Field, number>;
  if (col.date < 0 || col.maxDepth < 0 || col.duration < 0) throw new UddfParseError("The CSV needs columns for the date, the max depth and the time (duration) of each dive.");
  const at = (row: string[], f: Field) => (col[f] >= 0 ? row[col[f]]?.trim() || undefined : undefined);
  let skipped = 0;
  const dives = rows.flatMap((row, i): Dive[] => {
    const date = csvDate(at(row, "date") ?? "");
    const depth = number(at(row, "maxDepth"));
    const minutes = csvMinutes(at(row, "duration") ?? "");
    if (!date || !depth || depth <= 0 || depth > 350 || !minutes || minutes <= 0 || minutes > 24 * 60) {
      skipped++;
      return [];
    }
    const time = /^(\d{1,2})[:.](\d{2})/.exec(at(row, "time") ?? "");
    const start = `${date}T${time ? `${time[1].padStart(2, "0")}:${time[2]}` : "12:00"}:00`;
    const o2 = number(at(row, "o2"));
    const he = number(at(row, "he")) ?? 0;
    const mix = o2 ? { id: "mix1", name: "mix1", o2: o2 > 1 ? o2 / 100 : o2, he: he > 1 ? he / 100 : he } : null;
    const tank = number(at(row, "tank"));
    const startBar = number(at(row, "startBar"));
    const endBar = number(at(row, "endBar"));
    const buddy = at(row, "buddy");
    const notes = [at(row, "notes"), buddy ? `Buddy: ${buddy}` : null].filter(Boolean).join("\n") || null;
    const avg = number(at(row, "avgDepth"));
    return [
      {
        uddfId: `csv-${i + 1}`,
        number: number(at(row, "number")),
        start,
        site: at(row, "site") ?? null,
        location: at(row, "location") ?? null,
        maxDepthM: depth,
        durationS: Math.round(minutes * 60),
        minTempC: number(at(row, "temp")),
        notes,
        gasMixes: mix ? { mix1: mix } : {},
        tanks: tank || startBar || endBar ? [{ id: "tank1", mixId: mix ? "mix1" : null, volumeL: tank || null, startBar, endBar }] : [],
        samples: [],
        computer: null,
        manual: true,
        ...(avg && avg > 0 && avg <= depth ? { avgDepthM: avg } : {}),
      },
    ];
  });
  if (!dives.length) throw new UddfParseError(`No dives in the CSV: every row (${skipped}) misses a date, a max depth or a time.`);
  return { dives, skipped };
}
