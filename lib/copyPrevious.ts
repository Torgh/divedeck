/** What usually stays the same from one dive to the next, copied over instead of typed again. */

import { type Dive, gasLabel } from "./dive";
import type { DiveDetails, DiveRecord } from "./record";

/** A new dive like this one: where, with whom and with what. How deep, how long and how it felt are its own. */
export interface DiveTemplate {
  form: Partial<Record<"site" | "location" | "buddy" | "tankVolumeL" | "startBar" | "gas", string>>;
  extra: Pick<DiveDetails, "gearSetId" | "ballastKg" | "water" | "centre">;
}

export function templateOf(dive: Dive, details: DiveDetails, setIds: string[]): DiveTemplate {
  const tank = dive.tanks[0];
  const mix = dive.gasMixes[tank?.mixId ?? ""] ?? Object.values(dive.gasMixes)[0];
  const bar = tank?.startBar ? Math.round(tank.startBar) : null;
  const typed = { site: dive.site, location: dive.location, buddy: details.buddy, tankVolumeL: tank?.volumeL ?? details.tankVolumeL, startBar: bar, gas: mix && gasLabel(mix) };
  const { gearSetId, ballastKg, water, centre } = details;
  return {
    form: Object.fromEntries(Object.entries(typed).flatMap(([k, v]) => (v ? [[k, String(v)]] : []))),
    // Lead goes with its set: without the set it says nothing.
    extra: { ...(gearSetId && setIds.includes(gearSetId) ? { gearSetId, ...(ballastKg !== undefined ? { ballastKg } : {}) } : {}), ...(water ? { water } : {}), ...(centre ? { centre } : {}) },
  };
}

/** In the order they are listed on the button. */
export const COPIED = ["buddy", "gearSetId", "ballastKg", "centre"] as const;
type Copied = Partial<Pick<DiveDetails, (typeof COPIED)[number]>>;

export interface PreviousDive {
  seq: number;
  details: Copied;
}

export function previousDive(record: DiveRecord, seq: number): PreviousDive {
  return { seq, details: Object.fromEntries(COPIED.flatMap((k) => (record.details[k] !== undefined ? [[k, record.details[k]]] : []))) };
}

/**
 * The previous dive's values for the fields still empty here; null when there are none. What the diver
 * filled in stays. The lead goes with its set: with another one on this dive it isn't copied.
 */
export function copyFrom(previous: PreviousDive | null, details: DiveDetails, setIds: string[]): Copied | null {
  if (!previous) return null;
  const from = { ...previous.details };
  if (from.gearSetId && !setIds.includes(from.gearSetId)) delete from.gearSetId;
  if (details.gearSetId && details.gearSetId !== previous.details.gearSetId) delete from.ballastKg;
  const copied = Object.fromEntries(COPIED.flatMap((k) => (details[k] === undefined && from[k] !== undefined ? [[k, from[k]]] : []))) as Copied;
  return Object.keys(copied).length ? copied : null;
}
