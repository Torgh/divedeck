/** The diver's experience: the dives in the log and the ones before DiveDeck. */

import { chronological, type DiveRecord, effectiveDive } from "./record";

export interface Experience {
  /** Dives in the log. */
  logged: number;
  /** Dives before DiveDeck, as the diver counts them. */
  before: number;
  total: number;
  hours: number;
  deepestM: number | null;
  firstDate: string | null;
  lastDate: string | null;
}

export function experience(records: DiveRecord[], before = 0): Experience {
  const dives = chronological(records).map(effectiveDive);
  const dates = dives.map((d) => d.start).filter((s): s is string => !!s).sort();
  return {
    logged: dives.length,
    before,
    total: dives.length + before,
    hours: Math.round((dives.reduce((s, d) => s + d.durationS, 0) / 3600) * 10) / 10,
    deepestM: dives.length ? Math.max(...dives.map((d) => d.maxDepthM)) : null,
    firstDate: dates[0] ?? null,
    lastDate: dates[dates.length - 1] ?? null,
  };
}
