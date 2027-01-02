import { diveDoc, type DiveChange, type KitDocChange, mergeChange, onCopy, type PhoneChange, sentCopy, type SentCopy, type TripChange } from "../phoneChanges";
import type { Backend } from "./backends";
import { DiveStore } from "./diveStore";
import { KitStore } from "./kitStore";
import { TripStore } from "./tripStore";

export interface PhoneChangesResult {
  dives: number;
  trips: number;
  kit: boolean;
  /** What couldn't be saved, and why. */
  skipped: string[];
}

type Stores = { dives: DiveStore; trips: TripStore; kit: KitStore };

/** Next to the phone's file: what was last taken from the phone, so its next changes are merged onto that. */
export const MERGED_FILE_NAME = "merged.json";
interface Merged extends SentCopy {
  /** When it was merged here; an export made later already holds it. */
  mergedAt: string;
  /** A file it carried couldn't be read: the phone isn't told it arrived, and keeps its dives. */
  incomplete?: boolean;
}

async function merged(backend: Backend): Promise<Merged | null> {
  try {
    const data = await backend.read("phone", MERGED_FILE_NAME);
    const json = data && (JSON.parse(new TextDecoder().decode(data)) as Merged);
    return json && typeof json.at === "string" && typeof json.mergedAt === "string" && json.docs ? json : null;
  } catch {
    return null; // half-written: the changes are merged onto the copy they carry
  }
}

/** Which of the phone's files the log already holds: the export tells the phone. */
export async function takenFromPhone(backend: Backend): Promise<string | undefined> {
  const last = await merged(backend);
  return last && !last.incomplete ? last.at : undefined;
}

/** Saves a dive's change; false when there was nothing (left) to do. */
async function saveDive(c: DiveChange, { dives }: Stores, sets: Set<string>, skipped: string[]): Promise<boolean> {
  let there = await dives.get(c.id);
  if (!there && c.mine && !c.base) {
    // Deleted on the phone earlier and restored there since: back from the bin here too. Else logged by hand there.
    there = await dives.restore(c.id).catch(() => undefined);
    if (!there && c.record) there = await dives.addManual({ ...c.record, details: c.mine.details, review: null });
  }
  if (!there) {
    if (c.mine) skipped.push(`dive ${c.id.slice(0, 8)}: not in the log`);
    return false;
  }
  const doc = mergeChange(c, diveDoc(there), there.updatedAt);
  if (!doc) {
    await dives.remove(c.id); // to the bin, where it can be restored
    return true;
  }
  if (doc.details.gearSetId && doc.details.gearSetId !== there.details.gearSetId && !sets.has(doc.details.gearSetId)) {
    skipped.push(`dive ${c.id.slice(0, 8)}: no gear set "${doc.details.gearSetId}"`);
    delete doc.details.gearSetId;
  }
  await dives.update(c.id, (r) => {
    r.details = doc.details;
    r.dive.start = doc.start;
    r.review = doc.review ?? null;
  });
  return true;
}

async function saveTrip(c: TripChange, { trips }: Stores, skipped: string[]): Promise<boolean> {
  const there = await trips.get(c.id);
  if (!there && c.mine?.own && !c.base) {
    await trips.put(c.mine); // added on the phone
    return true;
  }
  if (!there) {
    if (c.mine) skipped.push(`trip ${c.id}: not saved on this PC`);
    return false;
  }
  if (!mergeChange(c, there, there.updatedAt)) return trips.delete(c.id);
  await trips.update(c.id, (plan) => {
    const next = mergeChange(c, structuredClone(plan), plan.updatedAt)!;
    for (const key of Object.keys(plan)) delete (plan as unknown as Record<string, unknown>)[key];
    Object.assign(plan, next);
  });
  return true;
}

/**
 * Merges what was changed on the phone into the log: each change onto the copy it was made on, so what
 * was changed here in the meantime stays. `sentAt` names the phone's file, `baseAt` the export the
 * phone had: when that is older than the last merge, the phone's changes start from what was merged.
 * A phone that has no export yet says what it sent (`sentBefore`): what was merged from anywhere else
 * isn't something it ever had, and its absence there is no deletion.
 */
export async function savePhoneChanges(input: PhoneChange[], { sentAt, baseAt, sentBefore, incomplete }: { sentAt: string; baseAt: string; sentBefore?: string[]; incomplete?: boolean }, stores: Stores): Promise<PhoneChangesResult> {
  const backend = stores.dives.backend;
  const before = await merged(backend);
  const last = before && baseAt < before.mergedAt && (!sentBefore || sentBefore.includes(before.at)) ? before : null;
  const result: PhoneChangesResult = { dives: 0, trips: 0, kit: false, skipped: [] };
  const mergedAt = new Date().toISOString();
  const changes = onCopy(input, last);
  // The kit first: a dive may point at a gear set made on the phone.
  const kit = changes.find((c): c is KitDocChange => c.kind === "kit");
  if (kit) {
    await stores.kit.replace((there) => ({ ...mergeChange(kit, there, there.updatedAt)!, updatedAt: mergedAt }));
    result.kit = true;
  }
  const sets = new Set((await stores.kit.get()).sets.map((s) => s.id));
  for (const c of changes) {
    if (c.kind === "dive" && (await saveDive(c, stores, sets, result.skipped))) result.dives++;
    if (c.kind === "trip" && (await saveTrip(c, stores, result.skipped))) result.trips++;
  }
  // Also when nothing was changed: the phone then learns that its file arrived.
  const copy: Merged = { at: sentAt, mergedAt, docs: { ...last?.docs, ...sentCopy(input, sentAt).docs }, ...(incomplete ? { incomplete } : {}) };
  await backend.write("phone", MERGED_FILE_NAME, JSON.stringify(copy));
  return result;
}
