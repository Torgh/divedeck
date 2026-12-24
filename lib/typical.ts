/**
 * What is typical, for a diver with too few dives for trends: a value from the latest dive next to
 * the usual range, and one thing to do on the next dive.
 */

import { ASCENT_WARN_M_MIN, SAFETY_STOP_S } from "./analysis";
import type { DiveRow } from "./views";

export type TypicalVerdict = "good" | "ok" | "work";

export interface TypicalLine {
  metric: "rmvLMin" | "maxAscentRateMMin" | "safetyStopS";
  value: number;
  verdict: TypicalVerdict;
}

/** Breathing: 12–20 L/min is a relaxed diver; new divers often start at 20–25. */
export const RMV_GOOD = 15;
export const RMV_OK = 20;

/** The latest dive against the usual values; a value the dive can't say is left out. */
export function typicalLines(d: DiveRow): TypicalLine[] {
  const out: TypicalLine[] = [];
  if (d.rmvLMin !== null) out.push({ metric: "rmvLMin", value: d.rmvLMin, verdict: d.rmvLMin <= RMV_GOOD ? "good" : d.rmvLMin <= RMV_OK ? "ok" : "work" });
  if (d.maxDepthM > 3 && d.maxAscentRateMMin !== null) out.push({ metric: "maxAscentRateMMin", value: d.maxAscentRateMMin, verdict: d.maxAscentRateMMin <= ASCENT_WARN_M_MIN ? "good" : d.maxAscentRateMMin <= ASCENT_WARN_M_MIN * 1.5 ? "ok" : "work" });
  if (d.maxDepthM >= 10 && d.safetyStopS !== null) out.push({ metric: "safetyStopS", value: d.safetyStopS, verdict: d.safetyStopS >= SAFETY_STOP_S ? "good" : d.safetyStopS >= SAFETY_STOP_S / 2 ? "ok" : "work" });
  return out;
}

/** The one thing for the next dive: the worst line, else filling in the tank so breathing can be read. */
export function nextDiveFocus(d: DiveRow): TypicalLine["metric"] | "fillTank" | "keepGoing" {
  const lines = typicalLines(d);
  const worst = lines.find((l) => l.verdict === "work") ?? lines.find((l) => l.verdict === "ok");
  if (worst) return worst.metric;
  return d.rmvLMin === null ? "fillTank" : "keepGoing";
}
