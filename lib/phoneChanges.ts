/**
 * What the diver changed on the phone, on its way to the PC. The phone edits the log with the same
 * code as the PC; here each dive, trip and the kit is compared with the copy the PC last sent, and
 * what differs travels with that earlier copy. Either side can then merge it (merge3.ts): the PC into
 * its log, the phone into a newer export, so nothing changed elsewhere in the meantime is lost.
 */

import { type Kit, KIT_FORMAT, readKit } from "./kit";
import { MANUAL_SOURCE } from "./manualDive";
import { merge3, sameJson } from "./merge3";
import { type DiveDetails, type DiveRecord, RECORD_FORMAT, type Review, REVIEW_MAX } from "./record";
import { isTripId, TRIP_FORMAT, type TripPlan } from "./trip";

export interface LogContent {
  dives: DiveRecord[];
  trips: TripPlan[];
  kit: Kit;
}

/** The part of a dive that can be changed: what was filled in, the start (a clock put right) and the debrief. */
export interface DiveDoc {
  details: DiveDetails;
  start: string | null;
  /** Null: none. Left out by apps from before the phone could save one: it then says nothing about it. */
  review?: Review | null;
}

interface Change<K extends string, D> {
  kind: K;
  id: string;
  /** When it was last changed on the phone. */
  at: string;
  /** The copy the change was made on; null for a dive added on the phone. */
  base: D | null;
  /** How it is on the phone; null when it was deleted. */
  mine: D | null;
}
export type DiveChange = Change<"dive", DiveDoc> & {
  /** The whole dive, when it was logged by hand on the phone. */
  record?: DiveRecord;
};
export type TripChange = Change<"trip", TripPlan>;
export type KitDocChange = Change<"kit", Kit>;
export type PhoneChange = DiveChange | TripChange | KitDocChange;
type Doc = PhoneChange["mine"];

/** The copies of what was sent (or merged) at a time, by changeKey. */
export interface SentCopy {
  at: string;
  docs: Record<string, Doc>;
}

export const changeKey = (c: { kind: string; id: string }) => `${c.kind}:${c.id}`;

export const diveDoc = (r: DiveRecord): DiveDoc => ({ details: r.details, start: r.dive.start, review: r.review });

/** Whether a debrief was saved (or taken away) on the phone: an older DiveDeck on the PC would lose it. */
export const changesReview = (c: PhoneChange): boolean => c.kind === "dive" && !!c.mine && c.mine.review !== undefined && !sameJson(c.mine.review, c.base?.review ?? null);

/** A debrief only one of them speaks of is no difference. */
const silent = (a: object, b: object) => (a as DiveDoc).review === undefined || (b as DiveDoc).review === undefined;

/** The same apart from when it was saved. */
function sameDoc(a: Doc | undefined, b: Doc | undefined): boolean {
  if (!a || !b) return (a ?? null) === (b ?? null);
  const without = { updatedAt: undefined, ...(silent(a, b) ? { review: undefined } : {}) };
  return sameJson({ ...a, ...without }, { ...b, ...without });
}

/** Everything that differs from the PC's copy, or from what was already sent to it. */
export function changesSince(base: LogContent, now: LogContent, sent: SentCopy[], removedAt: Record<string, string> = {}): PhoneChange[] {
  const out: PhoneChange[] = [];
  const add = (change: PhoneChange) => {
    const key = changeKey(change);
    // Sent, then changed back: the PC has to hear of that too.
    const resend = sent.some((s) => key in s.docs && !sameDoc(s.docs[key], change.mine));
    if (resend || !sameDoc(change.base, change.mine)) out.push(change);
  };
  const compare = <R extends { id: string; updatedAt: string }>(kind: "dive" | "trip", before: R[], after: R[], doc: (r: R) => Doc, extra: (r: R) => object) => {
    const [b, a] = [new Map(before.map((r) => [r.id, r])), new Map(after.map((r) => [r.id, r]))];
    for (const id of new Set([...b.keys(), ...a.keys()])) {
      const [was, is] = [b.get(id), a.get(id)];
      const at = is?.updatedAt ?? removedAt[`${kind}:${id}`] ?? was!.updatedAt;
      add({ kind, id, at, base: was ? doc(was) : null, mine: is ? doc(is) : null, ...(is && !was ? extra(is) : {}) } as PhoneChange);
    }
    // Added on the phone, sent, then deleted there: in neither copy any more.
    for (const key of new Set(sent.flatMap((s) => Object.keys(s.docs)))) {
      const id = key.slice(kind.length + 1);
      if (key.startsWith(`${kind}:`) && !b.has(id) && !a.has(id)) add({ kind, id, at: removedAt[key] ?? "", base: null, mine: null } as PhoneChange);
    }
  };
  compare("dive", base.dives, now.dives, diveDoc, (record) => ({ record }));
  compare("trip", base.trips, now.trips, (p) => p, () => ({}));
  add({ kind: "kit", id: "kit", at: now.kit.updatedAt, base: base.kit, mine: now.kit });
  return out;
}

export const sentCopy = (changes: PhoneChange[], at: string): SentCopy => ({ at, docs: Object.fromEntries(changes.map((c) => [changeKey(c), c.mine])) });

/** The changes, made on what the PC already took from the phone rather than on its older export. */
export function onCopy(changes: PhoneChange[], copy: SentCopy | null | undefined): PhoneChange[] {
  if (!copy) return changes;
  return changes.map((c) => {
    if (!(changeKey(c) in copy.docs)) return c;
    const base = copy.docs[changeKey(c)];
    // A copy from before debriefs went along: the change's own base knows which one there was.
    if (c.kind === "dive" && base && c.base && (base as DiveDoc).review === undefined) return { ...c, base: { ...(base as DiveDoc), review: c.base.review } };
    return { ...c, base } as PhoneChange;
  });
}

/** The phone's own to-dos whose numbers were given out on the PC meanwhile get the next free ones. */
function renumberTodos(base: TripPlan | null, mine: TripPlan, theirs: TripPlan): TripPlan {
  const before = new Set((base?.todos ?? []).map((t) => t.id));
  const there = new Map((theirs.todos ?? []).map((t) => [t.id, t.createdAt]));
  let last = [...(mine.todos ?? []), ...(theirs.todos ?? [])].reduce((n, t) => Math.max(n, Number(t.id.slice(1)) || 0), 0);
  const todos = mine.todos?.map((t) => (!before.has(t.id) && there.has(t.id) && there.get(t.id) !== t.createdAt ? { ...t, id: `t${++last}` } : t));
  return todos ? { ...mine, todos } : mine;
}

/**
 * One change merged into the other side's copy, last saved at `theirsAt`. Null: deleted, on either side
 * (a dive deleted on the PC doesn't come back because the phone still changed it).
 */
export function mergeChange<C extends PhoneChange>(change: C, theirs: C["mine"] | undefined, theirsAt: string): C["mine"] {
  const { base, mine } = change;
  if (sameDoc(base, mine)) return theirs ?? null;
  if (!mine) return null;
  if (!theirs) return base ? null : mine;
  const own = change.kind === "trip" ? renumberTodos(base as TripPlan | null, mine as TripPlan, theirs as TripPlan) : mine;
  const merged = merge3(base ?? undefined, own, theirs, change.at >= theirsAt) as Doc & { updatedAt?: string };
  if (change.kind === "dive") return { ...merged, review: mergeReview(base as DiveDoc | null, mine as DiveDoc, theirs as DiveDoc, change.at >= theirsAt) } as C["mine"];
  return (change.kind === "kit" ? tidyKit(merged as Kit) : merged) as C["mine"];
}

/** The debrief, whole. Where it isn't known what there was before, one that is there isn't replaced. */
function mergeReview(base: DiveDoc | null, mine: DiveDoc, theirs: DiveDoc, mineWins: boolean): Review | null {
  if (mine.review === undefined) return theirs.review ?? null;
  if (base && base.review === undefined) return theirs.review ?? mine.review;
  return merge3(base?.review ?? null, mine.review, theirs.review ?? null, mineWins) as Review | null;
}

/** A set can't hold gear the other side removed, and only one set is for new dives. */
function tidyKit(kit: Kit): Kit {
  const items = new Set(kit.items.map((i) => i.id));
  let marked = false;
  const sets = kit.sets.map((set) => {
    const { forNewDives, ...rest } = set;
    const keep = !!forNewDives && !marked;
    marked ||= keep;
    return { ...rest, itemIds: set.itemIds.filter((id) => items.has(id)), ...(keep ? { forNewDives } : {}) };
  });
  return { ...kit, sets };
}

/** The log with the phone's changes merged in: how the phone shows a newer export. */
export function withChanges(log: LogContent, changes: PhoneChange[]): LogContent {
  const dives = new Map(log.dives.map((r) => [r.id, r]));
  const trips = new Map(log.trips.map((p) => [p.id, p]));
  let { kit } = log;
  for (const c of changes) {
    if (c.kind === "dive") {
      const there = dives.get(c.id);
      const doc = mergeChange(c, there && diveDoc(there), there?.updatedAt ?? "");
      const record = there ?? c.record;
      if (!doc || !record) dives.delete(c.id);
      else if (!there || !sameDoc(doc, diveDoc(there))) dives.set(c.id, { ...record, details: doc.details, review: doc.review ?? null, dive: { ...record.dive, start: doc.start }, updatedAt: c.at });
    } else if (c.kind === "trip") {
      const there = trips.get(c.id);
      const plan = mergeChange(c, there, there?.updatedAt ?? "");
      if (plan) trips.set(c.id, plan);
      else trips.delete(c.id);
    } else kit = mergeChange(c, kit, kit.updatedAt) ?? kit;
  }
  return { dives: [...dives.values()], trips: [...trips.values()], kit };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** What the phone sent is a file anyone could have put there: only links the app itself would save. */
function readDiveDoc(v: unknown): DiveDoc | null {
  if (!isObject(v) || !isObject(v.details)) return null;
  const details = { ...v.details } as DiveDetails;
  if (details.photos) details.photos = Array.isArray(details.photos) ? details.photos.filter((p) => /^https:\/\//.test(p?.url)) : [];
  if (!details.photos?.length) delete details.photos;
  const review = readReview(v.review);
  return { details, start: typeof v.start === "string" ? v.start : null, ...(review === undefined ? {} : { review }) };
}

function readReview(v: unknown): Review | null | undefined {
  if (v === null) return null;
  if (!isObject(v) || typeof v.markdown !== "string" || v.markdown.length > REVIEW_MAX || typeof v.savedAt !== "string") return undefined;
  return { markdown: v.markdown, savedAt: v.savedAt };
}

/** Reads stored or sent changes, skipping what doesn't look like one. */
export function readChanges(json: unknown): PhoneChange[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((c): PhoneChange[] => {
    if (!isObject(c) || typeof c.id !== "string" || typeof c.at !== "string") return [];
    const { id, at } = c;
    // A dive's id is its fingerprint, and the name of its file in the bin.
    if (c.kind === "dive" && !/^[0-9a-f]{8,64}$/.test(id)) return [];
    const read = <D>(v: unknown, as: (v: unknown) => D | null): D | null | undefined => (v === null ? null : (as(v) ?? undefined));
    if (c.kind === "dive") {
      const [base, mine] = [read(c.base, readDiveDoc), read(c.mine, readDiveDoc)];
      if (base === undefined || mine === undefined) return [];
      const r = c.record as DiveRecord | undefined;
      const own = isObject(r) && r.format === RECORD_FORMAT && r.id === id && r.source?.sha256 === MANUAL_SOURCE && isObject(r.dive);
      return [{ kind: "dive", id, at, base, mine, ...(own ? { record: r } : {}) }];
    }
    if (c.kind === "trip") {
      if (!isTripId(id)) return [];
      const plan = (v: unknown) => (isObject(v) && v.format === TRIP_FORMAT && v.id === id && Array.isArray(v.dives) ? (v as unknown as TripPlan) : null);
      const [base, mine] = [read(c.base, plan), read(c.mine, plan)];
      return base === undefined || mine === undefined ? [] : [{ kind: "trip", id, at, base, mine }];
    }
    const kits = [c.base, c.mine];
    if (c.kind !== "kit" || !kits.every((k) => isObject(k) && k.format === KIT_FORMAT)) return [];
    return [{ kind: "kit", id: "kit", at, base: readKit(c.base), mine: readKit(c.mine) }];
  });
}
