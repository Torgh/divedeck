import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { type DiveDeckExport, readExport } from "@/lib/exportFile";
import type { PhoneFile } from "@/lib/phoneDives";
import { countEdits, type PhoneEdits, readEdits } from "@/lib/phoneEdits";
import type { OwnFiles } from "@/lib/phoneLog";
import { type PhoneState, readState } from "@/lib/phoneSync";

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
const at = (path: string) => ({ path, directory: Directory.Data, encoding: Encoding.UTF8 });

async function readJson(path: string): Promise<unknown> {
  const { data } = await Filesystem.readFile(at(path));
  return JSON.parse(typeof data === "string" ? data : await data.text());
}

export async function loadLog(): Promise<DiveDeckExport | null> {
  try {
    return readExport(await readJson(FILE));
  } catch {
    return null; // nothing imported yet
  }
}

export async function saveLog(log: DiveDeckExport): Promise<void> {
  await Filesystem.writeFile({ ...at(FILE), data: JSON.stringify(log) });
}

export async function loadPhoneFiles(): Promise<PhoneFile[]> {
  try {
    const files = await readJson(PHONE_FILES);
    return Array.isArray(files) ? files : [];
  } catch {
    return []; // none imported on the phone
  }
}

export async function savePhoneFiles(files: PhoneFile[]): Promise<void> {
  if (files.length) await Filesystem.writeFile({ ...at(PHONE_FILES), data: JSON.stringify(files) });
  else await remove(PHONE_FILES);
}

const remove = (path: string) => Filesystem.deleteFile({ path, directory: Directory.Data }).catch(() => undefined);

export async function loadState(files: PhoneFile[]): Promise<PhoneState & { unsent: boolean }> {
  try {
    const json = await readJson(STATE);
    return { ...readState(json, files), unsent: !!(json as { unsent?: unknown }).unsent };
  } catch {
    return { ...readState(null, files), unsent: files.length > 0 }; // nothing changed on the phone
  }
}

/** The imported files are kept apart (savePhoneFiles): they are large and rarely change. `tookOver`: the old edits are in it. */
export async function saveState({ changes, sent, unsent }: PhoneState & { unsent: boolean }, tookOver = false): Promise<void> {
  await Filesystem.writeFile({ ...at(STATE), data: JSON.stringify({ changes, sent, unsent }) });
  if (tookOver) await remove(OLD_EDITS);
}

export async function loadOldEdits(): Promise<PhoneEdits | null> {
  try {
    const edits = readEdits(await readJson(OLD_EDITS));
    return countEdits(edits) ? edits : null;
  } catch {
    return null;
  }
}

export async function loadOwnFiles(): Promise<OwnFiles> {
  try {
    const own = await readJson(OWN);
    return typeof own === "object" && own !== null ? (own as OwnFiles) : {};
  } catch {
    return {};
  }
}

export async function saveOwnFiles(own: OwnFiles): Promise<void> {
  if (Object.keys(own).length) await Filesystem.writeFile({ ...at(OWN), data: JSON.stringify(own) });
  else await remove(OWN);
}

export async function forgetLog(): Promise<void> {
  for (const file of [FILE, PHONE_FILES, STATE, OWN, OLD_EDITS]) await remove(file);
}
