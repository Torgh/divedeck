/**
 * A dive logged by hand, without a dive computer's file: a rented computer, a flat battery, an old
 * paper logbook. It has what the diver knows (when, how deep, how long, the tank) and no profile, so
 * the analysis checks only the depth, the time and the gas (analysis.ts, `manual`).
 */

import type { Dive } from "./dive";
import type { Water } from "./kit";
import { chronological, type DiveDetails, type DiveRecord, effectiveDive, newRecord } from "./record";

/** What a dive logged by hand is stored from; metric units. */
export interface ManualDiveInput {
  /** Local date and time it started: YYYY-MM-DDTHH:MM. */
  start: string;
  maxDepthM: number;
  durationMin: number;
  avgDepthM?: number;
  minTempC?: number;
  startBar?: number;
  endBar?: number;
  site?: string;
  location?: string;
  buddy?: string;
  notes?: string;
  tankVolumeL?: number;
  gas?: { o2: number; he: number };
  /** Taken over from another dive with the same gear or place. */
  gearSetId?: string;
  ballastKg?: number;
  water?: Water;
  centre?: string;
}

/** The original-file hash a dive logged by hand carries: it has none. */
export const MANUAL_SOURCE = "manual";

export class ManualDiveError extends Error {}

function randomId(): string {
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The dive (its number in the log) that a new one would overlap in time, so most likely the same one; null without one. */
export function sameTimeDive(records: DiveRecord[], input: Pick<ManualDiveInput, "start" | "durationMin">): number | null {
  const from = Date.parse(`${input.start}:00Z`);
  const to = from + input.durationMin * 60_000;
  const i = chronological(records).findIndex((r) => {
    const { start, durationS } = effectiveDive(r);
    const at = start ? Date.parse(`${start.slice(0, 16)}:00Z`) : Number.NaN;
    return at < to && at + durationS * 1000 > from;
  });
  return i < 0 ? null : i + 1;
}

/** Throws when a dive being logged at `at` (UTC) would start later than that in any time zone: the start is local, and clocks run up to UTC+14. */
export function refuseFuture(start: string, at: string): void {
  if (Date.parse(`${start}:00Z`) > Date.parse(at) + 14 * 3_600_000) throw new ManualDiveError("The dive is in the future.");
}

/** A new record for a dive logged by hand. Throws ManualDiveError on values that can't be a dive. */
export function manualDive(input: ManualDiveInput, at: string, id = randomId()): DiveRecord {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input.start)) throw new ManualDiveError("The start is a date and time, YYYY-MM-DDTHH:MM.");
  if (!(input.maxDepthM > 0 && input.maxDepthM <= 350)) throw new ManualDiveError("The max depth is between 0 and 350 m.");
  if (!(input.durationMin > 0 && input.durationMin <= 24 * 60)) throw new ManualDiveError("The time is between 1 minute and 24 hours.");
  if (input.avgDepthM !== undefined && !(input.avgDepthM > 0 && input.avgDepthM <= input.maxDepthM)) {
    throw new ManualDiveError("The average depth is above 0 and not deeper than the max depth.");
  }
  if (input.startBar !== undefined && input.endBar !== undefined && input.endBar > input.startBar) {
    throw new ManualDiveError("The tank can't end with more than it started with.");
  }
  const dive: Dive = {
    uddfId: id,
    number: null,
    start: `${input.start}:00`,
    site: null,
    location: null,
    maxDepthM: input.maxDepthM,
    durationS: Math.round(input.durationMin * 60),
    minTempC: input.minTempC ?? null,
    notes: null,
    gasMixes: {},
    tanks: input.startBar !== undefined || input.endBar !== undefined ? [{ id: "tank1", mixId: null, volumeL: null, startBar: input.startBar ?? null, endBar: input.endBar ?? null }] : [],
    samples: [],
    computer: null,
    manual: true,
    ...(input.avgDepthM !== undefined ? { avgDepthM: input.avgDepthM } : {}),
  };
  const record = newRecord(id, dive, "", MANUAL_SOURCE, at);
  const details: DiveDetails = {};
  for (const key of ["site", "location", "buddy", "notes", "gearSetId", "centre"] as const) {
    const text = input[key]?.trim();
    if (text) details[key] = text;
  }
  if (input.tankVolumeL !== undefined) details.tankVolumeL = input.tankVolumeL;
  if (input.gas) details.gas = input.gas;
  if (input.ballastKg !== undefined) details.ballastKg = input.ballastKg;
  if (input.water) details.water = input.water;
  record.details = details;
  return record;
}
