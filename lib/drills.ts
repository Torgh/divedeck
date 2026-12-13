/**
 * Skills practised on a dive, ticked off afterwards: the ones that fade without practice and save a
 * dive when something goes wrong. Each is "due" when not practised for half a year.
 */

import { REFRESHER_DAYS } from "./progressPath";
import { chronological, type DiveRecord, effectiveDive } from "./record";

export const DRILLS = ["smb", "hover", "maskClear", "regRecovery", "airShare", "navigation", "cesa"] as const;
export type Drill = (typeof DRILLS)[number];

export interface DrillState {
  drill: Drill;
  /** The last dive it was practised on. */
  last: { seq: number; id: string; date: string } | null;
  times: number;
  /** Never practised, or not for REFRESHER_DAYS. */
  due: boolean;
}

/** Every drill with when it was last practised, the due ones first (never practised before stale). */
export function drillStates(records: DiveRecord[], today: string): DrillState[] {
  const log = chronological(records).map((r, i) => ({ r, seq: i + 1, date: effectiveDive(r).start?.slice(0, 10) ?? null }));
  const cutoff = new Date(Date.parse(`${today}T00:00:00Z`) - REFRESHER_DAYS * 86_400_000).toISOString().slice(0, 10);
  const states = DRILLS.map((drill): DrillState => {
    const done = log.filter((d) => d.r.details.drills?.includes(drill) && d.date);
    const last = done.at(-1);
    return { drill, last: last ? { seq: last.seq, id: last.r.id, date: last.date! } : null, times: done.length, due: !last || last.date! < cutoff };
  });
  const rank = (s: DrillState) => (s.due ? (s.last ? 1 : 2) : 3);
  return states.sort((a, b) => rank(a) - rank(b) || (a.last?.date ?? "").localeCompare(b.last?.date ?? ""));
}

/** Drills worth doing on the next dive: the due ones, at most `n`, only once the diver ticks drills at all. */
export function drillsToPractise(records: DiveRecord[], today: string, n = 3): Drill[] {
  const states = drillStates(records, today);
  if (!states.some((s) => s.times)) return [];
  return states.filter((s) => s.due).slice(0, n).map((s) => s.drill);
}
