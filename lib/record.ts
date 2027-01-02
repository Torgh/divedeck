/**
 * A dive as it is stored: one JSON file per dive. It keeps what the dive computer recorded (`dive`,
 * parsed from the original UDDF file), what the diver or the coach filled in later (`details`) and
 * the coach's review. The analysis is computed when the dive is read, from the dive with the details
 * applied, so a tank volume filled in later gives the dive its gas consumption at once.
 */

import type { Drill } from "./drills";
import type { DiveConditions } from "./conditions";
import { analyzeDive, type DiveAnalysis } from "./analysis";
import type { Lang } from "./i18n";
import { type Dive, type GasMix, gasLabel } from "./dive";
import type { Water } from "./kit";
import { PARSER_VERSION } from "./uddf";

export const RECORD_FORMAT = "ai-diving-monitor/dive";
/** How long a deleted dive can be restored, in days. */
export const BIN_DAYS = 30;
/** How many earlier versions of a dive's details and debrief are kept. */
export const HISTORY_KEEP = 5;
export const RECORD_VERSION = 1;

/** What the dive computer doesn't record, filled in by the diver or the coach. */
export interface DiveDetails {
  site?: string;
  location?: string;
  buddy?: string;
  notes?: string;
  /** Volume of the main (first) tank, in litres. */
  tankVolumeL?: number;
  /** Gas in the main tank, as fractions 0..1. */
  gas?: { o2: number; he: number };
  /** The gear set dived with (an id from the kit). */
  gearSetId?: string;
  /** The lead actually carried, kg. */
  ballastKg?: number;
  /** The water, when it differs from the site's (or the site has none). */
  water?: Water;
  /** How the weighting felt, from clearly too light to clearly too heavy. */
  weighting?: Weighting;
  /** Not used to correct the lead estimate (an odd dive: borrowed kit, a camera that floated…). */
  weightingIgnored?: boolean;
  /** Left out of the trends and progress charts (a course, a pool session, borrowed kit). */
  leaveOut?: boolean;
  /** The weather and sea at the dive's place and hour, from Open-Meteo (conditions.ts). */
  conditions?: DiveConditions;

  // How it went, as the diver felt it.
  /** Cold, fine or warm in the suit worn. */
  feltTemp?: FeltTemp;
  /** Horizontal visibility, metres. */
  visibilityM?: number;
  current?: Current;
  /** Trouble equalising or ear pain. */
  ears?: boolean;
  seasick?: boolean;
  /** What kind of dive it was: boat, night, wreck… */
  tags?: DiveTag[];
  /** The site, 1–5 stars. */
  siteStars?: number;
  /** The dive centre it was dived with. */
  centre?: string;
  /** Would the diver dive the site (with that centre) again. */
  wouldReturn?: "yes" | "no";
  /** What the diver saw: "turtle", "manta", "nudibranch"… */
  marineLife?: string[];
  /** Links to the dive's photos or videos (an album, a shared file); the files stay where they are. */
  photos?: DivePhoto[];
  /** Skills practised on the dive (drills.ts). */
  drills?: Drill[];
  /** Minutes the start was moved to correct the computer's clock (clockCheck.ts); already in dive.start. */
  clockShiftMin?: number;
}

export interface DivePhoto {
  /** https only. */
  url: string;
  caption?: string;
}

/** The species, trimmed, without empty ones or repeats (any case), in the order given. */
export function cleanLife(names: string[]): string[] {
  const seen = new Set<string>();
  return names.flatMap((n) => {
    const name = n.trim().replace(/\s+/g, " ");
    const key = name.toLowerCase();
    if (!name || seen.has(key)) return [];
    seen.add(key);
    return [name];
  });
}

/** How the weighting felt, from much too light to much too heavy (light and heavy mean "a bit"). */
export const WEIGHTINGS = ["veryLight", "light", "ok", "heavy", "veryHeavy"] as const;
export type Weighting = (typeof WEIGHTINGS)[number];
export type FeltTemp = "cold" | "ok" | "warm";
export type Current = "none" | "light" | "strong";
export const DIVE_TAGS = ["boat", "shore", "night", "wreck", "drift", "reef", "wall", "cave", "deep", "training"] as const;
export type DiveTag = (typeof DIVE_TAGS)[number];

/** A change to the details: a field set, or removed with null or an empty string; left out, kept. */
export type DetailsPatch = { [K in keyof DiveDetails]?: DiveDetails[K] | null };

/** The details with the patch applied (texts trimmed), as the PC and the phone both save them. */
export function applyDetailsPatch(details: DiveDetails, patch: DetailsPatch): DiveDetails {
  const out: Record<string, unknown> = { ...details };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    if (value === null || value === "" || value === false || (Array.isArray(value) && !value.length)) delete out[key];
    else if (key === "marineLife") {
      const life = cleanLife(value as string[]);
      if (life.length) out[key] = life;
      else delete out[key];
    } else out[key] = typeof value === "string" ? value.trim() : value;
  }
  return out as DiveDetails;
}

/** Far longer than any debrief; a whole book pasted by mistake is refused. */
export const REVIEW_MAX = 50_000;

export interface Review {
  markdown: string;
  savedAt: string;
}

export interface DiveRecord {
  format: typeof RECORD_FORMAT;
  version: number;
  /** The dive's fingerprint: the same dive imported twice gets the same id. */
  id: string;
  importedAt: string;
  updatedAt: string;
  source: { fileName: string; sha256: string; uddfId: string };
  /** The parser version that read `dive`; older dives are parsed again from the original file. */
  parserVersion: number;
  dive: Dive;
  details: DiveDetails;
  review: Review | null;
  /** The dive's id in the Python version's database, when it was migrated from there. */
  legacyId?: number;
}

/** A dive just imported from its original file: nothing filled in yet. */
export function newRecord(id: string, dive: Dive, fileName: string, sha256: string, at: string): DiveRecord {
  return {
    format: RECORD_FORMAT,
    version: RECORD_VERSION,
    id,
    importedAt: at,
    updatedAt: at,
    source: { fileName, sha256, uddfId: dive.uddfId },
    parserVersion: PARSER_VERSION,
    dive,
    details: {},
    review: null,
  };
}

export const DIVER_GAS_ID = "diver-gas";

/** The dive with the diver's details applied: what the analysis and the coach work from. */
export function effectiveDive(record: DiveRecord): Dive {
  // The profile is shared with the record, never changed: copying every sample is what made a long log slow.
  const { dive: stored, details } = record;
  const dive: Dive = { ...stored, gasMixes: { ...stored.gasMixes }, tanks: (stored.tanks ?? []).map((t) => ({ ...t })) };
  if (details.site !== undefined) dive.site = details.site;
  if (details.location !== undefined) dive.location = details.location;
  if (details.notes !== undefined) dive.notes = details.notes;
  if (details.tankVolumeL !== undefined || details.gas) {
    if (!dive.tanks.length) dive.tanks.push({ id: "tank1", mixId: null, volumeL: null, startBar: null, endBar: null });
    const main = dive.tanks[0];
    if (details.tankVolumeL !== undefined) main.volumeL = details.tankVolumeL;
    if (details.gas) {
      const mix: GasMix = { id: DIVER_GAS_ID, name: "", ...details.gas };
      mix.name = gasLabel(mix);
      dive.gasMixes[DIVER_GAS_ID] = mix;
      // The first sample names the starting gas; replace it unless it is a switch to another gas.
      const first = dive.samples[0];
      if (first && (first.mixRef === null || first.mixRef === main.mixId)) dive.samples = [{ ...first, mixRef: DIVER_GAS_ID }, ...dive.samples.slice(1)];
      main.mixId = DIVER_GAS_ID;
    }
  }
  if (details.notes === undefined) dive.notes = cleanNotes(dive.notes);
  // Some computers (Shearwater) don't link the tank to its gas: the first sample's gas, or the only one, is the tank's.
  const tank = dive.tanks?.[0];
  if (tank && !(tank.mixId && Object.hasOwn(dive.gasMixes, tank.mixId))) {
    const first = dive.samples?.[0]?.mixRef;
    const ids = Object.keys(dive.gasMixes);
    if (first && Object.hasOwn(dive.gasMixes, first)) tank.mixId = first;
    else if (ids.length === 1) tank.mixId = ids[0];
  }
  return dive;
}

const NOTE_LABEL = /(^|\s)(\p{Lu}[\p{L}]*):/gu;

/**
 * Notes without the empty labels of a computer's notes template ("Summary: Environment: Gas: Gear: Issues:"),
 * or null when nothing else is left. Notes with nothing to drop come back as they were.
 */
export function cleanNotes(notes: string | null | undefined): string | null {
  if (!notes) return null;
  const labels = [...notes.matchAll(NOTE_LABEL)].map((m) => ({ label: m[2], from: m.index + m[1].length, to: m.index + m[0].length }));
  if (!labels.length) return notes.trim() || null;
  const parts: string[] = [];
  const before = notes.slice(0, labels[0].from).trim();
  if (before) parts.push(before);
  let dropped = false;
  labels.forEach((l, i) => {
    const text = notes.slice(l.to, labels[i + 1]?.from ?? notes.length).trim();
    if (text) parts.push(`${l.label}: ${text}`);
    else dropped = true;
  });
  if (!dropped) return notes.trim() || null;
  return parts.join(" ") || null;
}

/** Analyses by the stored dive, then by what is filled in and the language: most dives never change between two looks. */
const analysed = new WeakMap<Dive, Map<string, DiveAnalysis>>();
/** The languages, and an edit or two. */
const KEPT_PER_DIVE = 6;

export function analyzeRecord(record: DiveRecord, lang: Lang = "en"): DiveAnalysis {
  let kept = analysed.get(record.dive);
  if (!kept) analysed.set(record.dive, (kept = new Map()));
  const { site, location, notes, tankVolumeL, gas } = record.details;
  const key = JSON.stringify([lang, record.dive.start, site, location, notes, tankVolumeL, gas]);
  let analysis = kept.get(key);
  if (!analysis) {
    analysis = analyzeDive(effectiveDive(record), lang);
    if (kept.size >= KEPT_PER_DIVE) kept.delete(kept.keys().next().value!);
    kept.set(key, analysis);
  }
  return { ...analysis, metrics: { ...analysis.metrics }, findings: analysis.findings.map((f) => ({ ...f })) };
}

/** "2026-09-25 2029 Koparki (3f2a…).dive.json": sortable, readable, and found again by its id. */
export function recordFileName(record: DiveRecord): string {
  const when = record.dive.start ? record.dive.start.slice(0, 16).replace("T", " ").replace(":", "") : "undated";
  const site = (record.details.site ?? record.dive.site ?? "")
    .replace(/[^\p{L}\p{N} ._-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  return `${[when, site].filter(Boolean).join(" ")} (${record.id}).dive.json`;
}

/** Oldest first, like the Python version: by start time, then in import order. */
export function chronological(records: DiveRecord[]): DiveRecord[] {
  const key = (r: DiveRecord) => [r.dive.start ?? "", r.importedAt, r.id];
  const compare = (a: string[], b: string[]) => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
    return 0;
  };
  return [...records].sort((a, b) => compare(key(a), key(b)));
}

/**
 * A gas written the way divers do: "air", "EAN32", "nitrox 32", "32%", "oxygen", "Tx 18/45",
 * "trimix 18/45", "18/45". Returns fractions, or null when it can't be read.
 */
export function parseGas(text: string): { o2: number; he: number } | null {
  const t = text.trim().toLowerCase().replace(/,/g, ".");
  if (t === "air" || t === "powietrze" || t === "aire") return { o2: 0.21, he: 0 };
  if (t === "oxygen" || t === "o2" || t === "tlen" || t === "oxígeno" || t === "oxigeno" || t === "100%") return { o2: 1, he: 0 };
  const mix = /^(?:tx|trimix|heliair|helitrox)?\s*(\d{1,3}(?:\.\d+)?)\s*\/\s*(\d{1,2}(?:\.\d+)?)$/.exec(t);
  const nitrox = /^(?:ean|eanx|nitrox|nx)?\s*(\d{1,3}(?:\.\d+)?)\s*%?$/.exec(t);
  const [o2, he] = mix ? [Number(mix[1]), Number(mix[2])] : nitrox ? [Number(nitrox[1]), 0] : [NaN, NaN];
  if (!(o2 >= 5 && o2 <= 100 && he >= 0 && o2 + he <= 100)) return null;
  return { o2: o2 / 100, he: he / 100 };
}

export type TodoKind = "tank-volume" | "site" | "review" | "gas";

export interface Todo {
  kind: TodoKind;
  /** Record ids. */
  dives: string[];
  /** What is missing and what filling it in gives. */
  text: string;
}

/** The dives that miss something the app needs. A debrief is a suggestion, not something missing. */
export const divesMissingData = (todos: Pick<Todo, "kind" | "dives">[]): number => new Set(todos.filter((t) => t.kind !== "review").flatMap((t) => t.dives)).size;

/** What is still missing in the log, most useful to fill in first ("to sort out", as in TripDeck). */
export function logTodos(records: DiveRecord[]): Todo[] {
  const dives = (pick: (r: DiveRecord, dive: Dive) => boolean) =>
    chronological(records)
      .filter((r) => pick(r, effectiveDive(r)))
      .map((r) => r.id);
  const todos: Todo[] = [
    {
      kind: "tank-volume",
      dives: dives((_, d) => d.tanks.some((t) => t.startBar && t.endBar !== null && !t.volumeL)),
      text: "Tank volume missing: gas consumption (RMV in L/min) can't be computed. Ask the diver for the tank size (e.g. 12 L, 2×12 L) and save it with update_dive.",
    },
    {
      kind: "gas",
      dives: dives((_, d) => Object.keys(d.gasMixes).length === 0),
      text: "Gas unknown: ppO2, CNS and END can't be checked. Ask which gas was breathed and save it with update_dive.",
    },
    {
      kind: "site",
      dives: dives((_, d) => !d.site),
      text: "Dive site missing. Ask where the dive was and save it with update_dive.",
    },
    {
      kind: "review",
      dives: dives((r) => r.review === null),
      text: "No debrief yet. Offer one (the dive-review prompt) and save it with save_dive_summary.",
    },
  ];
  return todos.filter((t) => t.dives.length > 0);
}
