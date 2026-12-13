/**
 * The diver's own dive sites: one entry per site, built from the log. Spellings that differ only in
 * case, accents, spaces or punctuation ("Koparki", "koparki ", "Kopárki") are one site; other names
 * for the same place are merged by the diver (renameSite in the store), which rewrites the dives.
 */

import { analyzeRecord, chronological, type DiveRecord, effectiveDive } from "./record";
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
  score: number;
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
}

/** The sites in the log, the most recently dived first; dives without a site are left out. */
export function siteCatalogue(records: DiveRecord[], kit?: Kit): SiteEntry[] {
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
    };
  });
  return entries.sort((a, b) => (b.lastStart ?? "").localeCompare(a.lastStart ?? "") || a.name.localeCompare(b.name));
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
