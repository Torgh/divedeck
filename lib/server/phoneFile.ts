import path from "node:path";
import { buildExport } from "../exportFile";
import type { Backend } from "./backends";
import { units } from "./config";
import { DiveStore } from "./diveStore";
import { readJson, writeFileAtomic } from "./files";
import { KitStore } from "./kitStore";
import { MERGED_FILE_NAME, takenFromPhone } from "./phoneChanges";
import { dataDir, envVar } from "./paths";
import { type ImportLine, importUpload } from "./phoneImport";
import { TripStore } from "./tripStore";

/**
 * The phone's file, kept up to date by DiveDeck itself, as TripDeck keeps its trip files: after every
 * change to the dives, trips or kit (by the app or by the companion through the MCP server), the
 * whole log is written to `phone/DiveDeck.divedeck.json` in DiveDeck's folder (on this PC, in
 * OneDrive or in My Drive › DiveDeck). On the phone, open that file from Drive or OneDrive.
 */
export const PHONE_AREA = "phone";
export const PHONE_FILE_NAME = "DiveDeck.divedeck.json";
/**
 * What the phone sends back (its own dives and changes), next to the phone's file. The diver's own
 * phone build puts it there on Google Drive; anyone can also drop it there by hand. DiveDeck reads
 * it, saves what it holds and removes it.
 */
export const FROM_PHONE_FILE_NAME = "from-phone.divedeck.json";
/** Changes come in bursts (an import, a review saved after the details): one write after they settle. */
export const PHONE_FILE_DELAY_MS = 3000;

/** Where the phone's file is, for people: a path on this PC, or "My Drive › DiveDeck › phone › …". */
export function phoneFileLocation(backend: Backend): string {
  return backend.kind === "google"
    ? `${backend.location} › ${PHONE_AREA} › ${PHONE_FILE_NAME}`
    : path.join(backend.location, PHONE_AREA, PHONE_FILE_NAME);
}

/** What the pages show about the phone's file: when it was last written, the last failure, the last file from the phone. */
export interface PhoneFileStatus {
  writtenAt?: string;
  /** The last write that failed, if none succeeded since. */
  failed?: { at: string; message: string };
  fromPhone?: { at: string; lines: ImportLine[] };
}

/** Kept in the data folder, so the MCP server's writes are seen by the app too. */
const statusFile = () => path.join(dataDir(), "phone-file.json");

export async function phoneFileStatus(): Promise<PhoneFileStatus> {
  return (await readJson<PhoneFileStatus>(statusFile())) ?? {};
}

async function noteStatus(change: Partial<PhoneFileStatus>, drop: (keyof PhoneFileStatus)[] = []): Promise<void> {
  const next = { ...(await phoneFileStatus()), ...change };
  for (const key of drop) delete next[key];
  await writeFileAtomic(statusFile(), JSON.stringify(next, null, 2)).catch(() => undefined);
}

/** Writes the phone's file now, from the log as it is in `backend`; the outcome is noted for the pages. */
export async function writePhoneFile(backend: Backend, now = new Date()): Promise<void> {
  try {
    // First, so the file never says it holds more of the phone's changes than it does.
    const fromPhoneAt = await takenFromPhone(backend);
    const [dives, trips, kit] = await Promise.all([new DiveStore(backend).list(), new TripStore(backend).list(), new KitStore(backend).get()]);
    const file = buildExport({ dives, trips, kit, units: units(), fromPhoneAt }, now.toISOString());
    await backend.write(PHONE_AREA, PHONE_FILE_NAME, JSON.stringify(file));
  } catch (err) {
    await noteStatus({ failed: { at: new Date().toISOString(), message: (err as Error).message } });
    throw err;
  }
  await noteStatus({ writtenAt: now.toISOString() }, ["failed"]);
}

/** Not more often than this, however many pages ask: on Google Drive each look is a request. */
export const FROM_PHONE_EVERY_MS = 30_000;
const lookedAt = new Map<string, number>();
let taking: Promise<ImportLine[] | null> | null = null;

/**
 * Saves what the phone sent, if it left a file next to the phone's file, and removes that file.
 * Returns what was saved, or null when there was nothing (or it was looked at a moment ago).
 */
export function takeFromPhone(backend: Backend, now = Date.now()): Promise<ImportLine[] | null> {
  const key = `${backend.kind}|${backend.location}`;
  if (taking) return taking;
  if (now - (lookedAt.get(key) ?? 0) < FROM_PHONE_EVERY_MS) return Promise.resolve(null);
  lookedAt.set(key, now);
  taking = (async () => {
    const data = await backend.read(PHONE_AREA, FROM_PHONE_FILE_NAME);
    if (!data) return null;
    const lines = await importUpload(FROM_PHONE_FILE_NAME, data, { dives: new DiveStore(backend), trips: new TripStore(backend), kit: new KitStore(backend) });
    await backend.remove(PHONE_AREA, FROM_PHONE_FILE_NAME);
    await noteStatus({ fromPhone: { at: new Date(now).toISOString(), lines } });
    return lines;
  })().finally(() => {
    taking = null;
  });
  return taking;
}

/** Tests: look for the phone's file again at once. */
export function forgetFromPhoneLooks() {
  lookedAt.clear();
}

const pending = new Map<string, ReturnType<typeof setTimeout>>();

/** Writes the phone's file once the changes to this backend settle; a failure only skips this write. */
export function schedulePhoneFile(backend: Backend): void {
  if (envVar("PHONE_FILE") === "off") return;
  const key = `${backend.kind}|${backend.location}`;
  clearTimeout(pending.get(key));
  const timer = setTimeout(() => {
    pending.delete(key);
    writePhoneFile(backend).catch((err: unknown) => console.error(`DiveDeck: the phone's file wasn't written: ${(err as Error).message}`));
  }, PHONE_FILE_DELAY_MS);
  timer.unref?.();
  pending.set(key, timer);
}

/** The backend, telling the phone's file about every change to the dives, trips or kit. */
export function withPhoneFile(backend: Backend): Backend {
  const changed = (area: string, name: string) => {
    if (area === "dives" || area === "trips" || area === "kit" || name === MERGED_FILE_NAME) schedulePhoneFile(backend);
  };
  return {
    kind: backend.kind,
    location: backend.location,
    list: (area) => backend.list(area),
    read: (area, name) => backend.read(area, name),
    async write(area, name, data) {
      await backend.write(area, name, data);
      changed(area, name);
    },
    async remove(area, name) {
      await backend.remove(area, name);
      changed(area, name);
    },
  };
}
