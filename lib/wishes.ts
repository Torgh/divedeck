/**
 * The dive sites the diver dreams of, with what they take, checked against the cards and the log: which
 * are within reach now, and what is missing for the rest. One can be sent to a trip as an idea.
 */

import { type Cert, type CertLevel, depthLimit, pastLimit } from "./certs";
import type { Kit } from "./kit";
import { sameSite } from "./prep";
import { heldLevels } from "./progressPath";
import { chronological, type DiveRecord, effectiveDive } from "./record";

export interface Wish {
  id: string;
  name: string;
  location?: string;
  lat?: number;
  lng?: number;
  /** How deep the dive goes. */
  maxDepthM?: number;
  /** Logged dives the site asks for. */
  minDives?: number;
  /** The card it asks for. */
  level?: CertLevel;
  notes?: string;
  /** Where the requirements were read. */
  source?: string;
  /** Sent to this TripDeck trip, until TripDeck has taken it (tripWish). */
  tripId?: string;
}

export type WishMissing = { kind: "level"; level: CertLevel } | { kind: "depth"; limitM: number } | { kind: "dives"; have: number; need: number } | { kind: "experience"; deepestM: number };

export interface WishView extends Wish {
  /** The first dive there, once it is in the log. */
  dived: { id: string; seq: number } | null;
  missing: WishMissing[];
  /** Nothing known about what it takes: neither within reach nor out of it. */
  unknown: boolean;
}

/** Deeper than the deepest dive by more than this asks for dives in between. */
const STEP_M = 10;

export function wishViews(kit: Pick<Kit, "wishes" | "certs" | "diver">, records: DiveRecord[]): WishView[] {
  const certs: Cert[] = kit.certs ?? [];
  const held = heldLevels(certs);
  const log = chronological(records).map((r) => ({ id: r.id, dive: effectiveDive(r) }));
  const have = log.length + (kit.diver.divesBefore ?? 0);
  const deepest = log.length ? Math.max(...log.map((d) => d.dive.maxDepthM)) : 0;
  return (kit.wishes ?? []).map((w): WishView => {
    const at = log.findIndex((d) => sameSite(d.dive.site, w.name));
    const missing: WishMissing[] = [];
    if (w.level && w.level !== "other" && !held.has(w.level)) missing.push({ kind: "level", level: w.level });
    if (w.maxDepthM && pastLimit(w.maxDepthM, certs)) missing.push({ kind: "depth", limitM: depthLimit(certs)!.maxDepthM });
    if (w.minDives && have < w.minDives) missing.push({ kind: "dives", have, need: w.minDives });
    if (w.maxDepthM && log.length && w.maxDepthM > deepest + STEP_M) missing.push({ kind: "experience", deepestM: deepest });
    return { ...w, dived: at >= 0 ? { id: log[at].id, seq: at + 1 } : null, missing, unknown: !w.maxDepthM && !w.minDives && !w.level };
  });
}

/** The id of the card a wish becomes on a trip, the same in DiveDeck and TripDeck, so it is added once. */
export const wishCardId = (wishId: string) => `wish-${wishId}`.slice(0, 64);

/** Wishes on their way to a TripDeck trip, as its card takes them. */
export function wishesForTrip(kit: Pick<Kit, "wishes">, tripId: string) {
  return (kit.wishes ?? [])
    .filter((w) => w.tripId === tripId)
    .map(({ id, name, location, lat, lng, maxDepthM, notes }) => ({ cardId: wishCardId(id), name, location, lat, lng, maxDepthM, notes }));
}
