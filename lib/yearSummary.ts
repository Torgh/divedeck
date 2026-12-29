/**
 * A year (or any period) of diving in a few numbers: how much, how deep, the new sites and species,
 * and how the diver changed from its first dives to its last (gas, lead, score).
 */

import { forTrends } from "./analysis";
import { lifeSeen, siteKey } from "./siteCatalogue";
import { analyzeRecord, chronological, cleanLife, type DiveRecord, effectiveDive } from "./record";

export interface YearSummary {
  year: number;
  dives: number;
  minutes: number;
  deepest: { seq: number; id: string; maxDepthM: number } | null;
  longest: { seq: number; id: string; durationMin: number } | null;
  best: { seq: number; id: string; score: number } | null;
  /** Days with at least one dive. */
  days: number;
  sites: number;
  /** Sites dived for the first time this year. */
  newSites: string[];
  /** Places (location) dived. */
  places: string[];
  species: number;
  newSpecies: string[];
  /**
   * The year's first dives against its last (medians of up to three, none counted on both sides). A dip in
   * the pool doesn't count, as in the dashboard's trends, so the two never disagree over it.
   */
  rmv: { first: number; last: number } | null;
  lead: { first: number; last: number } | null;
  score: { first: number; last: number } | null;
  /** Night, wreck, boat… dives, by tag. */
  tags: Record<string, number>;
}

const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round(((s[m - 1] + s[m]) / 2) * 10) / 10;
};

/** First three against last three of the values (in dive order); needs at least two dives with one. */
function change(values: (number | null)[]): { first: number; last: number } | null {
  const xs = values.filter((v): v is number => v !== null);
  if (xs.length < 2) return null;
  const n = Math.min(3, Math.floor(xs.length / 2));
  return { first: median(xs.slice(0, n))!, last: median(xs.slice(-n))! };
}

/** The years with dives, newest first. */
export function divingYears(records: DiveRecord[]): number[] {
  return [...new Set(records.flatMap((r) => (r.dive.start ? [Number(r.dive.start.slice(0, 4))] : [])))].sort((a, b) => b - a);
}

/** The year in numbers; dives left out of the stats don't count. */
export function yearSummary(records: DiveRecord[], year: number): YearSummary {
  const { siteNames: _sites, life: _life, ...summary } = periodSummary(records, (r) => !!r.dive.start?.startsWith(String(year)), `${year}`);
  return { year, ...summary };
}

export interface PeriodSummary extends Omit<YearSummary, "year"> {
  siteNames: string[];
  /** The species seen, the most often seen first. */
  life: string[];
}

/** The dives `within` in numbers; new is what no dive before `from` ("2026", "2026-06-01") had. */
export function periodSummary(records: DiveRecord[], within: (r: DiveRecord) => boolean, from: string): PeriodSummary {
  const all = chronological(records).map((r, i) => ({ r, seq: i + 1, dive: effectiveDive(r) }));
  const inYear = all.filter((d) => within(d.r) && !d.r.details.leaveOut);
  const before = all.filter((d) => d.dive.start && d.dive.start < from);
  const rows = inYear.map((d) => ({ ...d, m: analyzeRecord(d.r).metrics }));
  const top = <T,>(pick: (x: (typeof rows)[number]) => number, make: (x: (typeof rows)[number]) => T): T | null =>
    rows.length ? make(rows.reduce((a, b) => (pick(b) > pick(a) ? b : a))) : null;

  const scored = rows.flatMap((x) => (x.m.score === null ? [] : [{ seq: x.seq, id: x.r.id, score: x.m.score }]));

  const siteNames = new Map<string, string>();
  for (const d of inYear) if (d.dive.site?.trim()) siteNames.set(siteKey(d.dive.site), siteNames.get(siteKey(d.dive.site)) ?? d.dive.site.trim());
  const knownSites = new Set(before.flatMap((d) => (d.dive.site ? [siteKey(d.dive.site)] : [])));
  const knownLife = new Set(before.flatMap((d) => cleanLife(d.r.details.marineLife ?? []).map((n) => n.toLowerCase())));
  const life = lifeSeen(inYear.map((d) => d.r));
  const tags: Record<string, number> = {};
  for (const d of inYear) for (const t of d.r.details.tags ?? []) tags[t] = (tags[t] ?? 0) + 1;

  const compared = forTrends(rows.map((x) => ({ ...x.m, ballastKg: x.r.details.ballastKg ?? null })));

  return {
    siteNames: [...siteNames.values()],
    life: life.map((l) => l.name),
    dives: rows.length,
    minutes: Math.round(rows.reduce((s, x) => s + x.m.durationMin, 0)),
    deepest: top((x) => x.m.maxDepthM, (x) => ({ seq: x.seq, id: x.r.id, maxDepthM: x.m.maxDepthM })),
    longest: top((x) => x.m.durationMin, (x) => ({ seq: x.seq, id: x.r.id, durationMin: Math.round(x.m.durationMin) })),
    best: scored.length ? scored.reduce((a, b) => (b.score > a.score ? b : a)) : null,
    days: new Set(inYear.flatMap((d) => (d.dive.start ? [d.dive.start.slice(0, 10)] : []))).size,
    sites: siteNames.size,
    newSites: [...siteNames].filter(([k]) => !knownSites.has(k)).map(([, name]) => name),
    places: [...new Set(inYear.flatMap((d) => (d.dive.location?.trim() ? [d.dive.location.trim()] : [])))],
    species: life.length,
    newSpecies: life.filter((l) => !knownLife.has(l.name.toLowerCase())).map((l) => l.name),
    rmv: change(compared.map((x) => x.rmvLMin)),
    lead: change(compared.map((x) => x.ballastKg)),
    score: change(compared.map((x) => x.score)),
    tags,
  };
}
