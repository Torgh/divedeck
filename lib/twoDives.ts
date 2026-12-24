/**
 * The second dive of the day, planned after the first: its own gas, the oxygen clock carried over the
 * surface interval, and the habits that keep a repeat dive easy. No no-deco time is worked out here:
 * only the dive computer worn on both dives knows it.
 */

import { ambientBar, cnsRatePerMin } from "./analysis";
import { type GasPlan, type GasPlanInput, planGas } from "./gasPlan";
import { pyRound } from "./py";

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

const cnsOf = (dive: PlannedDive) => cnsRatePerMin((dive.o2 ?? 0.21) * ambientBar(dive.depthM)) * dive.minutes;

export function planSecondDive(first: PlannedDive, intervalMin: number, second: PlannedDive): SecondDivePlan {
  const gas = planGas(second);
  const after = cnsOf(first);
  const left = after * 0.5 ** (Math.max(0, intervalMin) / CNS_HALF_LIFE_MIN);
  const total = left + cnsOf(second);

  const problems: SecondDiveProblem[] = [];
  if (total >= CNS_STOP_PERCENT || after >= CNS_STOP_PERCENT) problems.push("cnsUnsafe");
  else if (total >= CNS_CAUTION_PERCENT) problems.push("cnsHigh");
  if (second.minutes > gas.minutesAtDepth) problems.push("gasTooShort");
  if (second.depthM > first.depthM) problems.push("deeper");
  if (intervalMin < SURFACE_INTERVAL_MIN) problems.push("shortInterval");

  return { gas, cnsAfterFirst: pyRound(after, 0), cnsAtStart: pyRound(left, 0), cnsAfterSecond: pyRound(total, 0), problems };
}
