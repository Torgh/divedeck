import { type DiveDeckExport, readExport } from "@/lib/exportFile";
import type { PhoneFile } from "@/lib/phoneDives";
import { countEdits, type PhoneEdits, readEdits } from "@/lib/phoneEdits";
import type { OwnFiles } from "@/lib/phoneLog";
import { type PhoneState, readState } from "@/lib/phoneSync";
import { readJson, readRaw, removeFile as remove, renameFile, writeText } from "./files";

// The imported log, in the app's own storage: it survives restarts and works offline. In a desktop
// browser (bun run dev:mobile) Filesystem falls back to IndexedDB.
const FILE = "log.divedeck.json";
// The UDDF files imported on the phone, until an export from the PC holds their dives.
const PHONE_FILES = "phone-dives.json";
// What was changed on the phone and what was sent of it, until an export from the PC holds it.
const STATE = "phone-changes.json";
// Dives deleted here and earlier versions of what was filled in here: only on this phone.
const OWN = "phone-own.json";
// The changes as the app kept them before it could edit everything; taken over once.
const OLD_EDITS = "phone-edits.json";

const ALL = [FILE, PHONE_FILES, STATE, OWN, OLD_EDITS];
// Files that couldn't be read, kept when the diver goes on without them.
const ASIDE = "damaged-";

/** A file that is on the phone and can't be read. Never taken for "nothing here yet": the next save would replace it. */
export class DamagedFileError extends Error {
  constructor(
    readonly file: string,
    cause: unknown,
  ) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
  }
}

/** One stored file, read by `read`; `none` when there is no such file. */
async function load<T>(file: string, none: T, read: (json: unknown) => T): Promise<T> {
  try {
    const json = await readJson(file);
    return json === undefined ? none : read(json);
  } catch (e) {
    throw new DamagedFileError(file, e);
  }
}

const isObject = (v: unknown): v is object => typeof v === "object" && v !== null && !Array.isArray(v);
function need(ok: boolean) {
  if (!ok) throw new Error("The file holds something else than expected.");
}

/** Null: nothing imported yet. */
export const loadLog = () => load<DiveDeckExport | null>(FILE, null, readExport);

export async function saveLog(log: DiveDeckExport): Promise<void> {
  await writeText(FILE, JSON.stringify(log));
}

export const loadPhoneFiles = () =>
  load<PhoneFile[]>(PHONE_FILES, [], (files) => {
    need(Array.isArray(files));
    return files as PhoneFile[];
  });

export async function savePhoneFiles(files: PhoneFile[]): Promise<void> {
  if (files.length) await writeText(PHONE_FILES, JSON.stringify(files));
  else await remove(PHONE_FILES);
}

/** The changes, without the imported files (loadPhoneFiles); `unsent` undefined when none are kept yet. */
export const loadState = () =>
  load<PhoneState & { unsent?: boolean }>(STATE, readState(null, []), (json) => {
    need(isObject(json));
    return { ...readState(json, []), unsent: !!(json as { unsent?: unknown }).unsent };
  });

/** The imported files are kept apart (savePhoneFiles): they are large and rarely change. `tookOver`: the old edits are in it. */
export async function saveState({ changes, sent, unsent }: PhoneState & { unsent: boolean }, tookOver = false): Promise<void> {
  await writeText(STATE, JSON.stringify({ changes, sent, unsent }));
  if (tookOver) await remove(OLD_EDITS);
}

export const loadOldEdits = () =>
  load<PhoneEdits | null>(OLD_EDITS, null, (json) => {
    const edits = readEdits(json);
    return countEdits(edits) ? edits : null;
  });

export const loadOwnFiles = () =>
  load<OwnFiles>(OWN, {}, (own) => {
    need(isObject(own));
    return own as OwnFiles;
  });

export async function saveOwnFiles(own: OwnFiles): Promise<void> {
  if (Object.keys(own).length) await writeText(OWN, JSON.stringify(own));
  else await remove(OWN);
}

/** Moves files that can't be read out of the way, so the rest opens and nothing is written over them. */
export async function setAside(files: string[]): Promise<void> {
  // Changes to the PC's dives mean nothing without the PC's log: kept too, as they were.
  const changes = files.includes(FILE) && !files.includes(STATE) ? await readRaw(STATE) : null;
  if (changes !== null) await writeText(ASIDE + STATE, changes);
  for (const file of files) await renameFile(file, ASIDE + file);
}

/** Everything kept on the phone as it is, for someone to look into. */
export async function rawFiles(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const file of ALL) {
    const text = await readRaw(file).catch((e: Error) => `Can't be read: ${e.message}`);
    if (text !== null) out[file] = text;
  }
  return out;
}

export async function forgetLog(): Promise<void> {
  for (const file of ALL) {
    await remove(file);
    await remove(ASIDE + file);
  }
}
