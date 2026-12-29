/**
 * What a dive centre asks at the desk, on one page: sizes, the lead usually carried, the gear the
 * diver brings and the gear they need from the centre.
 */

import type { GearKind, GearSet, Kit } from "./kit";

export const SIZE_FIELDS = ["suitSize", "bcdSize", "shoeSize", "finSize"] as const;
export type SizeField = (typeof SIZE_FIELDS)[number];

/** Where a size is taken from when the diver hasn't typed one: their own piece of that kind. */
const FROM_KIND: Record<SizeField, GearKind> = { suitSize: "suit", bcdSize: "bcd", shoeSize: "boots", finSize: "fins" };

/** What every dive needs; the rest (lights, cameras) nobody misses at the desk. */
const NEEDED: GearKind[] = ["suit", "bcd", "regulator", "fins", "computer", "tank"];

export interface CentreCard {
  sizes: Partial<Record<SizeField, string>>;
  massKg: number | null;
  heightCm: number | null;
  lead: { kg: number; set: string } | null;
  own: string[];
  /** By kind: rented gear of the set, and what the set lacks. */
  rent: GearKind[];
}

export function centreCard(kit: Kit, set: GearSet | undefined): CentreCard {
  const items = (set?.itemIds ?? []).flatMap((id) => kit.items.find((i) => i.id === id) ?? []);
  const own = items.filter((i) => !i.rented);
  const sizes: CentreCard["sizes"] = {};
  for (const field of SIZE_FIELDS) {
    const size = kit.diver[field] ?? [...own, ...kit.items.filter((i) => !i.rented)].find((i) => i.kind === FROM_KIND[field] && i.size)?.size;
    if (size) sizes[field] = size;
  }
  return {
    sizes,
    massKg: kit.diver.massKg ?? null,
    heightCm: kit.diver.heightCm ?? null,
    lead: set?.ballastKg !== undefined ? { kg: set.ballastKg, set: set.name } : null,
    own: own.map((i) => i.name),
    // Without a set there is no telling what is brought.
    rent: set ? [...new Set([...NEEDED.filter((k) => !own.some((i) => i.kind === k)), ...items.filter((i) => i.rented).map((i) => i.kind)])] : [],
  };
}
