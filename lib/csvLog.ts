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

/** Splits CSV text into rows of cells with the line each starts on, quotes handled; the delimiter is the header's most used of , ; and tab. */
function csvTable(text: string): { line: number; cells: string[] }[] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = [",", ";", "\t"].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
  const rows: { line: number; cells: string[] }[] = [];
  let line = 1;
  let from = 1;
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
      else {
        if (c === "\n") line++;
        cell += c;
      }
    } else if (c === '"') quoted = true;
    else if (c === delimiter) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push({ line: from, cells: row });
      row = [];
      cell = "";
      from = ++line;
    } else cell += c;
  }
  if (cell || row.length) rows.push({ line: from, cells: [...row, cell] });
  return rows.filter((r) => r.cells.some((x) => x.trim()));
}

const clean = (h: string) => h.toLowerCase().replace(/\(.*?\)|\[.*?\]/g, "").replace(/\s+/g, " ").trim();

const number = (text: string | undefined): number | null => {
  const t = text?.trim().replace(",", ".").replace(/[^\d.+-]/g, "");
  const n = t ? Number(t) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** "2024-05-01", "01.05.2024", "01/05/2024" (day first) as YYYY-MM-DD; null for a day that isn't in the calendar (31.02). */
export function csvDate(text: string): string | null {
  const t = text.trim();
  const iso = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?!\d)/.exec(t);
  const day = /^(\d{1,2})[-./](\d{1,2})[-./](\d{4})(?!\d)/.exec(t);
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]] : day ? [day[3], day[2], day[1]] : [];
  if (!y || !m || !d) return null;
  const date = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const at = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(date) ? date : null;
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
  const header = csvTable(text.slice(0, 2000))[0]?.cells.map(clean) ?? [];
  const has = (f: Field) => header.some((h) => HEADERS[f].includes(h));
  return has("date") && has("maxDepth") && has("duration");
}

/** A row that isn't a dive: the line it is on in the file, and what is missing or can't be read ("" when the cell is empty). */
export interface CsvSkipped {
  line: number;
  problems: { field: "date" | "maxDepth" | "duration"; value: string }[];
}

/** What a CSV log holds: its dives, and the rows left out with the reason. Throws only when it isn't a dive table. */
export function readCsvLog(text: string): { dives: Dive[]; skipped: CsvSkipped[] } {
  const [header, ...rows] = csvTable(text.replace(/^﻿/, ""));
  if (!header) throw new UddfParseError("The CSV file is empty.");
  const names = header.cells.map(clean);
  const col = Object.fromEntries((Object.keys(HEADERS) as Field[]).map((f) => [f, names.findIndex((h) => HEADERS[f].includes(h))])) as Record<Field, number>;
  if (col.date < 0 || col.maxDepth < 0 || col.duration < 0) throw new UddfParseError("The CSV needs columns for the date, the max depth and the time (duration) of each dive.");
  const at = (row: string[], f: Field) => (col[f] >= 0 ? row[col[f]]?.trim() || undefined : undefined);
  const skipped: CsvSkipped[] = [];
  const dives = rows.flatMap(({ line, cells: row }, i): Dive[] => {
    const date = csvDate(at(row, "date") ?? "");
    const depth = number(at(row, "maxDepth"));
    const minutes = csvMinutes(at(row, "duration") ?? "");
    const depthOk = !!depth && depth > 0 && depth <= 350;
    const minutesOk = !!minutes && minutes > 0 && minutes <= 24 * 60;
    if (!date || !depthOk || !minutesOk) {
      const wrong = [...(date ? [] : (["date"] as const)), ...(depthOk ? [] : (["maxDepth"] as const)), ...(minutesOk ? [] : (["duration"] as const))];
      skipped.push({ line, problems: wrong.map((field) => ({ field, value: at(row, field) ?? "" })) });
      return [];
    }
    // An hour no clock shows is as good as none.
    const time = /^([01]?\d|2[0-3])[:.]([0-5]\d)/.exec(at(row, "time") ?? "");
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
  return { dives, skipped };
}

/** The dives in a CSV log, and the rows left out. Throws when there is no dive in it. */
export function parseCsvLog(text: string): { dives: Dive[]; skipped: CsvSkipped[] } {
  const read = readCsvLog(text);
  if (!read.dives.length) throw new UddfParseError(`No dives in the CSV: every row (${read.skipped.length}) misses a date, a max depth or a time.`);
  return read;
}
