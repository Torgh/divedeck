/** The water a planned dive's lead is worked out for, and who said so. */

import { type GearSet, type Kit, type Water, waterOf } from "./kit";

export interface PlanWater {
  water: Water;
  /** "assumed": nobody said, so salt water is taken, which needs the most lead. */
  from: "site" | "trip" | "set" | "assumed";
}

/**
 * The site's own water first, then the trip's. The set's is only what it is usually dived in: on a trip
 * it says nothing (a lake set taken to the sea would come out kilograms too light), so there salt water
 * is assumed until the diver says which water it is.
 */
export function planWater(kit: Kit, set: Pick<GearSet, "water"> | null, site: string, trip: { water?: Water } | null): PlanWater {
  const known = waterOf(kit, {}, site)?.water;
  if (known) return { water: known, from: "site" };
  if (trip?.water) return { water: trip.water, from: "trip" };
  if (!trip && set?.water) return { water: set.water, from: "set" };
  return { water: "salt", from: "assumed" };
}
