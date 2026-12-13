import type { Dive } from "../dive";
import { newDiveDetails } from "../diveDefaults";
import type { DiveDetails } from "../record";
import { KitStore } from "./kitStore";
import { TripStore } from "./tripStore";

/** Reads the kit and trips once, for an import: what each new dive is given (diveDefaults.ts). */
export async function fillInNewDives(kits = new KitStore(), trips = new TripStore()): Promise<(dive: Dive) => DiveDetails> {
  const [kit, plans] = await Promise.all([kits.get(), trips.list()]);
  return (dive) => newDiveDetails(dive, kit, plans);
}
