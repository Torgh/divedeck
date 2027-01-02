/**
 * The tank to plan the next dive with when nobody said which: one answer for the Plan screen, the
 * trips' dive cards and the companion, so the same dive never gets two different gas plans.
 */

import type { Kit } from "./kit";
import { chronological, type DiveRecord, effectiveDive } from "./record";

/** A full tank, counted a little low: the turn pressure then comes early rather than late. */
export const PLAN_START_BAR = 200;

export interface UsualTank {
  /** The gear set it is from: the trip's, else the last dive's, else the one for new dives, else the first. */
  setId: string | null;
  /** The set's own tank, else the latest one logged; null when neither is known. */
  tankL: number | null;
  startBar: number;
}

/** The volume of the tank in a set, if it has one. */
export function setTankL(kit: Pick<Kit, "items" | "sets">, setId: string | null): number | null {
  const set = kit.sets.find((s) => s.id === setId);
  return (set && kit.items.find((i) => i.kind === "tank" && i.volumeL && set.itemIds.includes(i.id))?.volumeL) ?? null;
}

/** `chosen`: the set of the trip the dive is on (tripSet). */
export function usualTank(records: DiveRecord[], kit: Pick<Kit, "items" | "sets">, chosen?: string): UsualTank {
  const log = chronological(records);
  const worn = log.at(-1)?.details.gearSetId;
  const set = kit.sets.find((s) => s.id === chosen) ?? kit.sets.find((s) => s.id === worn) ?? kit.sets.find((s) => s.forNewDives) ?? kit.sets[0];
  const setId = set?.id ?? null;
  let logged: number | null = null;
  for (let i = log.length - 1; i >= 0 && logged === null; i--) logged = effectiveDive(log[i]).tanks[0]?.volumeL ?? null;
  return { setId, tankL: setTankL(kit, setId) ?? logged, startBar: PLAN_START_BAR };
}

/** `plan` with the usual tank and fill where it names none. */
export function withUsualTank<P extends { tankL?: number; startBar?: number }>(plan: P, records: DiveRecord[], kit: Pick<Kit, "items" | "sets">, chosen?: string): P {
  const usual = usualTank(records, kit, chosen);
  return { ...plan, tankL: plan.tankL ?? usual.tankL ?? undefined, startBar: plan.startBar ?? usual.startBar };
}
