/**
 * Before a trip: the documents that must still be valid on its last day, the suit for the water
 * from how the diver's suits felt before, a packing list from the kit and the trip, and the
 * emergency card the companion researched for the trip's region (kept offline on the phone).
 */

import { type GearItem, type GearSet, type Kit, type Water, waterOf } from "./kit";
import { chronological, effectiveDive, type DiveRecord } from "./record";
import type { TripPlan } from "./trip";

export type DocumentKind = "medical" | "insurance" | "nitroxCard" | "other";
export const DOCUMENT_KINDS: DocumentKind[] = ["medical", "insurance", "nitroxCard", "other"];

/** A paper the dive centre may ask for, with the day it runs out. */
export interface TravelDocument {
  id: string;
  kind: DocumentKind;
  /** "DAN Europe", "Dr Nowak"… */
  name?: string;
  /** The policy or card number. */
  number?: string;
  /** The insurer's emergency line. */
  phone?: string;
  /** "YYYY-MM-DD". */
  expires?: string;
}

export type DocumentStatus = "expired" | "expiresDuringTrip" | "expiresSoon" | "ok" | "noDate";

/** How each document stands for a trip ending on `end` (or today when the trip has no dates). */
export function documentStatus(docs: TravelDocument[], end: string | null, today: string): { doc: TravelDocument; status: DocumentStatus }[] {
  const soon = new Date(Date.parse(`${today}T00:00:00Z`) + 30 * 86_400_000).toISOString().slice(0, 10);
  return docs.map((doc) => {
    const e = doc.expires;
    const status: DocumentStatus = !e ? "noDate" : e < today ? "expired" : end && e < end ? "expiresDuringTrip" : e <= soon ? "expiresSoon" : "ok";
    return { doc, status };
  });
}

/** What a dive trip usually needs that the diver hasn't saved: insurance always, nitrox card when a dive plans nitrox. */
export function missingDocuments(docs: TravelDocument[], plan: TripPlan): DocumentKind[] {
  const has = new Set(docs.map((d) => d.kind));
  const nitrox = plan.dives.some((d) => /nitrox|ean|tx|trimix/i.test(d.gas ?? ""));
  return [...(has.has("insurance") ? [] : (["insurance"] as const)), ...(nitrox && !has.has("nitroxCard") ? (["nitroxCard"] as const) : [])];
}

export type SuitVerdict = "fits" | "cold" | "warm" | "unknown";

export interface SuitAdvice {
  item: Pick<GearItem, "id" | "name" | "suitType" | "thicknessMm">;
  verdict: SuitVerdict;
  /** The coldest water it felt fine in, and the warmest it felt cold in, from the diver's dives. */
  fineDownToC: number | null;
  coldAtC: number | null;
}

/** Typical water for a suit when the diver hasn't dived it yet: drysuit any, semidry 14+, 7 mm 18+, 5 mm 22+, 3 mm 26+. */
export function typicalMinC(item: Pick<GearItem, "suitType" | "thicknessMm">): number | null {
  if (item.suitType === "drysuit") return -2;
  if (item.suitType === "semidry") return 14;
  const mm = item.thicknessMm;
  if (mm === undefined) return null;
  return mm >= 7 ? 18 : mm >= 5 ? 22 : mm >= 3 ? 26 : 28;
}

/** Each suit against the water, from the dives it was worn on (in a set) and how they felt. */
export function suitAdvice(kit: Kit, records: DiveRecord[], waterC: number): SuitAdvice[] {
  const suits = kit.items.filter((i) => i.kind === "suit");
  return suits.map((item) => {
    const worn = records.filter((r) => {
      const set = kit.sets.find((s) => s.id === r.details.gearSetId);
      return set?.itemIds.includes(item.id) && r.details.feltTemp && effectiveDive(r).minTempC !== null;
    });
    const temps = (felt: string[]) => worn.filter((r) => felt.includes(r.details.feltTemp!)).map((r) => effectiveDive(r).minTempC!);
    const fine = temps(["ok", "warm"]);
    const cold = temps(["cold"]);
    const fineDownToC = fine.length ? Math.min(...fine) : null;
    const coldAtC = cold.length ? Math.max(...cold) : null;
    const typical = typicalMinC(item);
    let verdict: SuitVerdict;
    if (coldAtC !== null && waterC <= coldAtC) verdict = "cold";
    else if (fineDownToC !== null && waterC >= fineDownToC) verdict = waterC - fineDownToC > 8 && item.suitType === "drysuit" ? "warm" : "fits";
    else if (typical === null) verdict = "unknown";
    else verdict = waterC < typical ? "cold" : waterC - typical > 8 ? "warm" : "fits";
    return { item: { id: item.id, name: item.name, suitType: item.suitType, thicknessMm: item.thicknessMm }, verdict, fineDownToC, coldAtC };
  });
}

/** A packing line's key, as ticked off on the trip. */
export const packingKey = (line: { reason: string; name: string }) => `${line.reason}:${line.name}`;

export type PackingReason = "set" | "rent" | "always" | "boat" | "night" | "nitrox" | "documents";

export interface PackingLine {
  /** A gear item's name, or a key under before.pack.* for the usual extras. */
  name: string;
  isKey: boolean;
  reason: PackingReason;
}

/** The water of a trip, when it is known: what the diver said, else what all its sites with a known water have. */
export function tripWater(kit: Kit, plan: Pick<TripPlan, "water" | "dives">): Water | null {
  const waters = new Set(plan.dives.flatMap((d) => waterOf(kit, {}, d.site)?.water ?? []));
  return plan.water ?? (waters.size === 1 ? [...waters][0] : null);
}

/**
 * The set a trip is dived with, one answer for the packing list, the gas plans and the dive centre's card:
 * the one chosen for it, else the last dive's, else the set for new dives, else the set dived most; but a
 * set meant for the trip's water goes before one that isn't. Salt water when nobody said which, as the plan's lead assumes (planWater.ts).
 */
export function tripSet(kit: Kit, records: DiveRecord[], plan: Pick<TripPlan, "gearSetId" | "water" | "dives">): GearSet | undefined {
  const used = new Map<string, number>();
  for (const r of records) if (r.details.gearSetId) used.set(r.details.gearSetId, (used.get(r.details.gearSetId) ?? 0) + 1);
  const chosen = kit.sets.find((s) => s.id === plan.gearSetId);
  if (chosen) return chosen;
  const worn = chronological(records).at(-1)?.details.gearSetId;
  const usual = [...kit.sets].sort((a, b) => Number(b.id === worn) - Number(a.id === worn) || Number(!!b.forNewDives) - Number(!!a.forNewDives) || (used.get(b.id) ?? 0) - (used.get(a.id) ?? 0));
  const water = tripWater(kit, plan) ?? "salt";
  // A set nobody gave a water to fits any: only one meant for another water gives way.
  return usual[0]?.water && usual[0].water !== water ? (usual.find((s) => s.water === water) ?? usual[0]) : usual[0];
}

/** The trip's set, and what its cards ask for. */
export function packingList(kit: Kit, records: DiveRecord[], plan: TripPlan): PackingLine[] {
  const set = tripSet(kit, records, plan);
  const lines: PackingLine[] = (set?.itemIds ?? []).flatMap((id) => {
    const item = kit.items.find((i) => i.id === id);
    return item ? [{ name: item.name, isKey: false, reason: item.rented ? ("rent" as const) : ("set" as const) }] : [];
  });
  const extra = (name: string, reason: PackingReason) => lines.push({ name, isKey: true, reason });
  extra("certCards", "always");
  extra("logbook", "always");
  extra("mask2", "always");
  const text = plan.dives.map((d) => `${d.title} ${d.site ?? ""}`).join(" ");
  if (/boat|łód|lodz|barco|liveaboard/i.test(text) || plan.dives.length) extra("smb", "boat");
  if (/night|nocn|noche/i.test(text) && !kit.items.some((i) => i.kind === "light" && set?.itemIds.includes(i.id))) extra("torch", "night");
  if (plan.dives.some((d) => /nitrox|ean|tx/i.test(d.gas ?? ""))) extra("nitroxCard", "nitrox");
  extra("insurance", "documents");
  return lines;
}

/** A piece of the diver's own gear in the bag, for the packing list of TripDeck and its weight. */
export interface BagItem {
  id: string;
  name: string;
  /** On land; left out when the kit doesn't say. */
  weightKg?: number;
  packed: boolean;
}

/** The trip's set as it is packed: without rented gear, and without a tank when there is a flight. */
export function bagItems(kit: Kit, records: DiveRecord[], plan: TripPlan): BagItem[] {
  const packed = new Set(plan.packed);
  return (tripSet(kit, records, plan)?.itemIds ?? []).flatMap((id) => {
    const item = kit.items.find((i) => i.id === id);
    if (!item || item.rented || (item.kind === "tank" && plan.flights?.length)) return [];
    return [{ id, name: item.name, ...(item.weightKg !== undefined ? { weightKg: item.weightKg } : {}), packed: packed.has(packingKey({ reason: "set", name: item.name })) }];
  });
}

/** What the companion found for the trip's region, for an emergency without signal. */
export interface TripEmergency {
  /** The nearest hyperbaric chamber: its name and place. */
  chamber?: string;
  chamberPhone?: string;
  /** DAN's (or the insurer's) emergency line for the region. */
  danPhone?: string;
  /** The local emergency number. */
  localEmergency?: string;
  hospital?: string;
  notes?: string;
  /** Where it was found, and when. */
  source?: string;
  savedAt: string;
}
