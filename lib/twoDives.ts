/**
 * The second dive of the day, planned after the first: its own gas, the oxygen clock carried over the
 * surface interval, and the habits that keep a repeat dive easy. No no-deco time is worked out here:
 * only the dive computer worn on both dives knows it.
 */

import { ambientBar, cnsRatePerMin } from "./analysis";
import { type GasPlan, type GasPlanInput, planGas } from "./gasPlan";
import { pyRound } from "./py";
import { analyzeRecord, chronological, type DiveRecord, effectiveDive } from "./record";

/** The CNS clock halves in this time at the surface (NOAA). */
export const CNS_HALF_LIFE_MIN = 90;
/** Shorter than this between two dives is worth a word. */
export const SURFACE_INTERVAL_MIN = 60;
/** Of the CNS clock, over both dives: the level the analysis of a dive calls elevated. */
export const CNS_CAUTION_PERCENT = 50;
export const CNS_STOP_PERCENT = 80;

export interface PlannedDive extends GasPlanInput {
  /** Planned dive time, minutes; counted as all of it at the planned depth. */
  minutes: number;
}

export type SecondDiveProblem = "deeper" | "shortInterval" | "gasTooShort" | "cnsHigh" | "cnsUnsafe";

export interface SecondDivePlan {
  gas: GasPlan;
  /** CNS clock in percent: after the first dive, left when the second starts, after the second. */
  cnsAfterFirst: number;
  cnsAtStart: number;
  cnsAfterSecond: number;
  problems: SecondDiveProblem[];
}

const cnsOf = (dive: Pick<PlannedDive, "o2" | "depthM" | "minutes">) => cnsRatePerMin((dive.o2 ?? 0.21) * ambientBar(dive.depthM)) * dive.minutes;
const decayed = (cns: number, minutes: number) => cns * 0.5 ** (Math.max(0, minutes) / CNS_HALF_LIFE_MIN);

/** The dives of the day already in the log, as what comes before the next one. */
export interface DivedToday {
  /** The latest one's number in the log, and its times ("YYYY-MM-DDTHH:MM", local). */
  seq: number;
  start: string;
  end: string;
  count: number;
  /** The deepest of the day. */
  depthM: number;
  /** The CNS clock after the latest one, with what was left of the others. */
  cnsPercent: number;
  /** From the end of the latest until now. */
  sinceMin: number;
}

/** What was dived today before `now` ("YYYY-MM-DDTHH:MM", local); null when nothing was. */
export function divedToday(records: DiveRecord[], now: string): DivedToday | null {
  const at = (local: string) => Date.parse(`${local.slice(0, 19).padEnd(19, ":00")}Z`) / 60_000;
  let day: DivedToday | null = null;
  chronological(records).forEach((r, i) => {
    const dive = effectiveDive(r);
    if (!dive.start?.startsWith(now.slice(0, 10)) || at(dive.start) > at(now)) return;
    const { metrics } = analyzeRecord(r);
    const start = at(dive.start);
    const end = start + metrics.durationMin;
    // Without a profile there is no CNS figure: counted as if all of it were at the deepest, on the richest gas.
    const o2 = Math.max(0.21, ...Object.values(dive.gasMixes).map((m) => m.o2));
    const own = metrics.cnsPercent ?? cnsOf({ o2, depthM: metrics.maxDepthM, minutes: metrics.durationMin });
    day = {
      seq: i + 1,
      start: dive.start.slice(0, 16),
      end: new Date(end * 60_000).toISOString().slice(0, 16),
      count: (day?.count ?? 0) + 1,
      depthM: Math.max(day?.depthM ?? 0, metrics.maxDepthM),
      cnsPercent: (day ? decayed(day.cnsPercent, start - at(day.end)) : 0) + own,
      sinceMin: Math.max(0, Math.round(at(now) - end)),
    };
  });
  return day;
}

/** `first`: a dive planned too, or what the log says was dived already. */
export function planSecondDive(first: PlannedDive | Pick<DivedToday, "depthM" | "cnsPercent">, intervalMin: number, second: PlannedDive): SecondDivePlan {
  const gas = planGas(second);
  const after = "cnsPercent" in first ? first.cnsPercent : cnsOf(first);
  const left = decayed(after, intervalMin);
  const total = left + cnsOf(second);

  const problems: SecondDiveProblem[] = [];
  if (total >= CNS_STOP_PERCENT || after >= CNS_STOP_PERCENT) problems.push("cnsUnsafe");
  else if (total >= CNS_CAUTION_PERCENT) problems.push("cnsHigh");
  if (second.minutes > gas.minutesAtDepth) problems.push("gasTooShort");
  if (second.depthM > first.depthM) problems.push("deeper");
  if (intervalMin < SURFACE_INTERVAL_MIN) problems.push("shortInterval");

  return { gas, cnsAfterFirst: pyRound(after, 0), cnsAtStart: pyRound(left, 0), cnsAfterSecond: pyRound(total, 0), problems };
}
