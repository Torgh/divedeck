import { linesLeftOut } from "../diveFile";
import { subsurfaceSites } from "../subsurface";
import { ExportFileError } from "../exportFile";
import type { PhoneChange } from "../phoneChanges";
import { isPhoneDives, readPhoneChanges, readPhoneDives, readPhoneEdits } from "../phoneDives";
import { countEdits, noEdits, type PhoneEdits } from "../phoneEdits";
import { UddfParseError } from "../uddf";
import { DiveStore } from "./diveStore";
import { KitStore } from "./kitStore";
import { fillInNewDives } from "./newDives";
import { savePhoneChanges } from "./phoneChanges";
import { savePhoneEdits } from "./phoneEdits";
import { TripStore } from "./tripStore";

/** One line of an import: dives added from a file, or the changes the phone sent, or why it failed. */
export interface ImportLine {
  file: string;
  added?: number;
  duplicates?: number;
  /** Lines of a CSV log that hold no dive (no date, depth or time). */
  leftOut?: number[];
  error?: string;
  dives?: number;
  todos?: number;
  trips?: number;
  /** The gear or the logbook's cards and documents changed. */
  kit?: boolean;
  skipped?: string[];
  /** Site positions taken from a Subsurface logbook, for the map. */
  positions?: number;
}

/** A Subsurface logbook's GPS positions, for the sites that have none yet. */
async function savePositions(data: Uint8Array, kit: KitStore): Promise<number> {
  if (!/<divelog[\s>]/i.test(new TextDecoder().decode(data.slice(0, 4096)))) return 0;
  const known = new Set(((await kit.get()).sitePositions ?? []).map((p) => p.name.trim().toLowerCase()));
  const fresh = subsurfaceSites(data).filter((s) => s.lat !== null && s.lng !== null && !known.has(s.name.toLowerCase()));
  if (fresh.length) await kit.update({ sitePositions: fresh.map((s) => ({ name: s.name, lat: s.lat, lng: s.lng })) });
  return fresh.length;
}

/** The original files in an upload: a UDDF file as it is, the file from the phone app as the ones it carries, with its changes. */
interface Upload {
  files: { name: string; data: Uint8Array }[];
  edits: PhoneEdits;
  sent: { changes: PhoneChange[]; sentAt: string; baseAt: string; sentBefore?: string[] } | null;
}
function originals(name: string, data: Uint8Array): Upload {
  if (!name.toLowerCase().endsWith(".json")) return { files: [{ name, data }], edits: noEdits(), sent: null };
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(data));
  } catch {
    throw new ExportFileError("This .json file isn't valid JSON.");
  }
  if (!isPhoneDives(json)) throw new ExportFileError("This isn't a file from the DiveDeck phone app. On the phone, use Your file → Send to PC.");
  return { files: readPhoneDives(json).map((f) => ({ name: f.fileName, data: f.data })), edits: readPhoneEdits(json), sent: readPhoneChanges(json) };
}

/**
 * Imports one file: a UDDF file, or the file the phone app sends (its dives, then its changes, so a
 * dive added on the phone gets its details too). Problems with the file become lines with an error.
 */
export async function importUpload(name: string, data: Uint8Array, stores = { dives: new DiveStore(), trips: new TripStore(), kit: new KitStore() }): Promise<ImportLine[]> {
  const lines: ImportLine[] = [];
  let found;
  try {
    found = originals(name, data);
  } catch (err) {
    if (!(err instanceof ExportFileError)) throw err;
    return [{ file: name, error: err.message }];
  }
  const hasEdits = countEdits(found.edits) > 0;
  if (!found.files.length && !hasEdits && !found.sent?.changes.length) lines.push({ file: name, error: "No dives in this file." });
  const fillIn = found.files.length ? await fillInNewDives(stores.kit, stores.trips) : undefined;
  for (const file of found.files) {
    const label = file.name === name ? name : `${file.name} (from the phone)`;
    try {
      // A dive deleted on the PC stays deleted, though the phone still holds it.
      const r = await stores.dives.importFile(file.name, file.data, { keepDeleted: true, fillIn });
      const positions = await savePositions(file.data, stores.kit);
      const leftOut = linesLeftOut(file.data, file.name);
      lines.push({ file: label, added: r.added.length, duplicates: r.duplicates.length, ...(leftOut.length ? { leftOut } : {}), ...(positions ? { positions } : {}) });
    } catch (err) {
      if (!(err instanceof UddfParseError)) throw err;
      lines.push({ file: label, error: err.message });
    }
  }
  if (hasEdits) {
    const saved = await savePhoneEdits(found.edits, stores.dives, stores.trips, stores.kit);
    lines.push({ file: `${name} (changes from the phone)`, dives: saved.dives, todos: saved.todos + saved.packed, skipped: saved.skipped });
  }
  // Also without changes: the dives' own arrival is then told to the phone.
  if (found.sent?.sentAt) {
    const saved = await savePhoneChanges(found.sent.changes, { ...found.sent, incomplete: lines.some((l) => l.error && l.file !== name) }, stores);
    if (found.sent.changes.length) lines.push({ file: `${name} (changes from the phone)`, dives: saved.dives, trips: saved.trips, kit: saved.kit, skipped: saved.skipped });
  }
  return lines;
}
