/**
 * How a trip's dive card stands: the companion's verdict while the plan is still the one it was given
 * for, and a first check from the log, the cards and the documents, which needs no AI. The first check
 * never says more than the numbers do: conditions, the season and the dive centre are the companion's.
 */

import { type Cert, pastLimit } from "./certs";
import { documentStatus, type TravelDocument } from "./beforeTrip";
import { formatDate } from "./format";
import { type Lang, translate } from "./i18n";
import type { DivePrep } from "./prep";
import type { CardPlan, TripDive } from "./trip";

export interface PlanChange {
  part: keyof CardPlan;
  from: string | number | null;
  to: string | number | null;
}

/** The parts of a card a verdict stands on. An hour's shift of the start doesn't undo it. */
const PARTS: (keyof CardPlan)[] = ["date", "site", "maxDepthM", "gas", "dives"];

const plain = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase().replace(/\s+/g, " ") : v) || null;

/** What the plan of a card is now, as far as its preparation depends on it. */
export function cardPlan(card: CardPlan): CardPlan {
  return Object.fromEntries(PARTS.flatMap((p) => (card[p] === undefined || card[p] === "" ? [] : [[p, card[p]]]))) as CardPlan;
}

/** What changed on the card since it was prepared; empty while the preparation still fits. */
export function planChanges(card: Pick<TripDive, "prep" | "verdict" | "preparedFor"> & CardPlan): PlanChange[] {
  const before = card.preparedFor;
  if (!before || (!card.verdict && !card.prep)) return [];
  // One dive is what a card without a number means.
  const value = (plan: CardPlan, part: keyof CardPlan) => plain(plan[part]) ?? (part === "dives" ? 1 : null);
  return PARTS.filter((part) => value(before, part) !== value(card, part)).map((part) => ({ part, from: before[part] ?? null, to: card[part] ?? null }));
}

/** The first check: `status` is null when there is too little to go by (no depth, or an empty log). */
export interface CardCheck {
  status: "ready" | "check" | null;
  /** What to sort out, in words, the most serious first. */
  reasons: string[];
}

export function checkCard(
  card: Pick<TripDive, "date" | "maxDepthM">,
  facts: DivePrep,
  { certs = [], documents = [], firstDay = true }: { certs?: Cert[]; documents?: TravelDocument[]; /** No diving on the trip before this day. */ firstDay?: boolean },
  today: string,
  lang: Lang = "en",
): CardCheck {
  const t = (key: Parameters<typeof translate>[1], params?: Parameters<typeof translate>[2]) => translate(lang, key, params);
  const reasons: string[] = [];
  const concern = (kind: DivePrep["concerns"][number]["kind"]) => reasons.push(...facts.concerns.filter((c) => c.kind === kind).map((c) => c.text));
  concern("ppo2");
  concern("gas");
  const past = card.maxDepthM ? pastLimit(card.maxDepthM, certs) : null;
  if (past) reasons.push(t("prep.pastLimit", { depth: card.maxDepthM!, limit: past.maxDepthM }));
  concern("deeper");
  // Later in the trip the dives before it have ended the break.
  if (firstDay) concern("refresher");
  concern("mix");
  const nitrox = facts.gas?.family === "nitrox";
  if (nitrox && !certs.some((c) => ["nitrox", "advancedNitrox", "trimix", "instructor"].includes(c.level)) && !documents.some((d) => d.kind === "nitroxCard"))
    reasons.push(t("prep.noNitroxCard"));
  for (const { doc, status } of documentStatus(documents, card.date ?? null, today))
    if ((status === "expired" || status === "expiresDuringTrip") && (doc.kind !== "nitroxCard" || nitrox))
      reasons.push(t("prep.documentRunsOut", { name: doc.name || t(`before.doc.${doc.kind}`), date: formatDate(doc.expires!, false, lang) }));
  if (reasons.length) return { status: "check", reasons };
  return { status: card.maxDepthM && facts.experience.dives ? "ready" : null, reasons };
}

/**
 * - `changed`: prepared for another plan than the card has now;
 * - `ready`, `check`: the companion's verdict; `prepared`: its preparation without one;
 * - `firstReady`, `firstCheck`: only the first check;
 * - `none`: nothing to go by yet.
 */
export type CardState = "changed" | "ready" | "check" | "prepared" | "firstReady" | "firstCheck" | "none";

export function cardState(card: Pick<TripDive, "prep" | "verdict" | "preparedFor"> & CardPlan, check?: CardCheck): CardState {
  if (planChanges(card).length) return "changed";
  if (card.verdict) return card.verdict.status;
  if (card.prep) return "prepared";
  return check?.status === "ready" ? "firstReady" : check?.status === "check" ? "firstCheck" : "none";
}

export const isReady = (state: CardState) => state === "ready" || state === "prepared" || state === "firstReady";
export const isToCheck = (state: CardState) => state === "changed" || state === "check" || state === "firstCheck";
