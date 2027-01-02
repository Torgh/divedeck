import { useSyncExternalStore } from "react";
import { type DiveDeckExport, noExportYet, readExport } from "@/lib/exportFile";
import type { LogContent } from "@/lib/phoneChanges";
import { isPhoneDives, type PhoneFile, withPhoneDives } from "@/lib/phoneDives";
import { type OwnFiles, PhoneLog } from "@/lib/phoneLog";
import { joinCopy, readCopy, withLog } from "@/lib/phoneCopy";
import { baseOf, emptyState, fromOldEdits, packForPc, type PhoneState, takeNewer } from "@/lib/phoneSync";
import { SAMPLE_HASHES } from "@/lib/samples";
import { type DamagedFileError, forgetLog, loadLog, loadOldEdits, loadOwnFiles, loadPhoneFiles, loadState, saveLog, saveOwnFiles, savePhoneFiles, saveState, setAside } from "./storage";

/**
 * The log on the phone: the PC's last export, the dives imported here and what was changed here, as
 * one log the pages and the API handlers work on. Everything that changes it is kept on the phone
 * before it is shown as saved.
 */
export interface PhoneView {
  pc: DiveDeckExport;
  content: LogContent;
  /** The dives imported here that the PC doesn't have yet. */
  phoneOnly: Set<string>;
  /** How many dives, trips (and the gear) were changed here and wait for the PC. */
  changes: number;
  /** Something changed since it was last sent. */
  unsent: boolean;
  /** Counts the changes worth sending; 0 until the first since the app started. */
  revision: number;
  /** When something of the diver's own (not the samples) last came in or changed here; "" when nothing did. */
  lastChange: string;
}

interface Held {
  pc: DiveDeckExport;
  state: PhoneState;
  log: PhoneLog;
}

let held: Held | null = null;
/** undefined while the stored log is read, null when nothing is imported yet. */
let view: PhoneView | null | undefined;
let unsent = false;
let revision = 0;
const listeners = new Set<() => void>();

export function subscribeLog(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

export const currentLog = () => view;
/** Whether a file from a DiveDeck on a PC is part of this log; one started on the phone has none. */
export const hasPc = () => !!view?.pc.exportedAt;
export const usePhoneLog = () => useSyncExternalStore(subscribeLog, currentLog);

export function phoneBackend(): PhoneLog {
  if (!held) throw new Error("No log on this phone yet.");
  return held.log;
}

function show() {
  view = held && {
    pc: held.pc,
    content: held.log.content(),
    phoneOnly: withPhoneDives(held.pc.dives, held.state.files).phoneOnly,
    changes: held.state.changes.length,
    unsent,
    revision,
    lastChange: [...held.state.files.filter((f) => !SAMPLE_HASHES.has(f.sha256)).map((f) => f.importedAt), ...held.state.changes.map((c) => c.at)].reduce((a, b) => (a > b ? a : b), ""),
  };
  for (const l of listeners) l();
}

/** One write after another, so an older state never lands on a newer one. */
let writing: Promise<void> = Promise.resolve();
function keep(write: () => Promise<void>): Promise<void> {
  const mine = writing.then(write);
  writing = mine.catch(() => undefined);
  return mine;
}

const keepState = () => keep(async () => void (held && (await saveState({ ...held.state, unsent }))));

/** What to do after each change the stores make. */
async function changed() {
  if (!held) return; // the log was removed meanwhile
  held.state = { ...held.state, changes: held.log.changes() };
  unsent = true;
  revision++;
  await keepState();
  await keep(async () => void (held && (await saveOwnFiles(held.log.own()))));
  show();
}

function open(pc: DiveDeckExport, state: PhoneState, own: OwnFiles = {}) {
  const log = held?.log ?? new PhoneLog(own, changed);
  log.open(baseOf(pc, state.files), state.changes, state.sent);
  held = { pc, state: { ...state, changes: log.changes() }, log };
}

/** What is stored on the phone and can't be read. Until the diver says what to do, nothing is shown or saved. */
export interface LogDamage {
  files: string[];
  /** Why the first of them can't be read. */
  reason: string;
}
let damage: LogDamage | null = null;
export const currentDamage = () => damage;
export const useLogDamage = () => useSyncExternalStore(subscribeLog, currentDamage);

/** Reads what is stored on the phone; once, at the start. `instead`: the PC's export, when the one kept here was lost. */
export async function loadPhoneLog(instead?: DiveDeckExport | null): Promise<void> {
  const parts = [loadLog(), loadPhoneFiles(), loadOwnFiles(), loadState(), loadOldEdits()] as const;
  const broken = (await Promise.allSettled(parts)).flatMap((r) => (r.status === "rejected" ? [r.reason as DamagedFileError] : []));
  damage = broken.length ? { files: broken.map((e) => e.file), reason: broken[0].message } : null;
  if (damage) {
    for (const l of listeners) l();
    return;
  }
  const [kept, files, own, { unsent: waiting, ...stored }, old] = await Promise.all(parts);
  // Dives of the phone's own without the log they were next to are still a log.
  const pc = kept ?? instead ?? (files.length || stored.changes.length ? noExportYet() : null);
  if (!pc) {
    view = null;
    for (const l of listeners) l();
    return;
  }
  unsent = waiting ?? files.length > 0;
  let state: PhoneState = { ...stored, files };
  if (old) {
    state = { ...state, changes: fromOldEdits(old, pc, files, new Date().toISOString()) };
    unsent = true;
  }
  open(pc, state, own);
  if (old) await saveState({ ...held!.state, unsent }, true);
  if (!kept) await keep(() => saveLog(pc));
  show();
}

/**
 * Goes on after damage: what can't be read is set aside, never deleted, and the rest opens, together
 * with the PC's export or a backup when the diver has one (`json`).
 */
export async function recoverLog(json?: unknown): Promise<void> {
  if (!damage) return;
  // Read first: a wrong file changes nothing.
  const copy = isPhoneDives(json) ? readCopy(json) : null;
  const next = json !== undefined && !copy ? readExport(json) : null;
  await setAside(damage.files);
  await loadPhoneLog(next ?? copy?.log);
  if (next) await takeExport(next);
  if (copy) await takeCopy(json);
}

/** Takes a newer export from the PC; what was changed here and isn't in it stays. */
export async function takeExport(next: DiveDeckExport): Promise<void> {
  const state = held ? takeNewer(held.state, next) : emptyState();
  open(next, state);
  // Still waiting though something was sent: sent again, in case the PC never got it.
  unsent = held!.state.files.length > 0 || held!.state.changes.length > 0;
  // The changes first: with the older export they only wait longer, but a newer export without them loses them.
  await keepState();
  await keep(() => saveLog(next));
  await keep(() => savePhoneFiles(held!.state.files));
  show();
}

/** Starts a log on the phone itself, without the PC's file; when that comes, takeExport() brings the two together. */
export async function startAlone(): Promise<void> {
  if (!held) await takeExport(noExportYet());
}

/** Adds a UDDF file imported on the phone. */
export async function addPhoneFile(file: PhoneFile): Promise<void> {
  if (!held) return;
  const files = [...held.state.files, file];
  await keep(() => savePhoneFiles(files));
  open(held.pc, { ...held.state, files });
  unsent = true;
  revision++;
  await keepState();
  show();
}

/** Takes files imported here (their dives with them) out of the log again. */
export async function removePhoneFiles(which: (file: PhoneFile) => boolean): Promise<void> {
  if (!held) return;
  const files = held.state.files.filter((f) => !which(f));
  await keep(() => savePhoneFiles(files));
  open(held.pc, { ...held.state, files });
  await keepState();
  show();
}

/** Everything that waits, remembered as sent, so the PC's confirmation is recognised. */
async function pack(at: string, whole: boolean): Promise<string> {
  if (!held) throw new Error("No log on this phone yet.");
  const packed = packForPc(held.state, held.pc, at);
  held.state = packed.state;
  held.log.noteSent(packed.state.sent);
  await keepState();
  show();
  return JSON.stringify(whole ? withLog(packed.file, held.pc, held.log.own()) : packed.file);
}

/** The file for the PC (`whole`: with the PC's export too, a copy to restore from). */
export async function packLog(at: string, whole = false): Promise<string> {
  const before = unsent;
  unsent = false;
  return pack(at, whole).catch((e) => {
    unsent = before;
    throw e;
  });
}

/** The whole log as a file to keep. What waits for the PC or Drive still waits; a PC that is given the file is recognised too. */
export const backupLog = (at: string): Promise<string> => pack(at, true);

/** Reads back a copy, from Drive or a backup file: the whole log on a phone without one, else added to the log here. */
export async function takeCopy(json: unknown): Promise<void> {
  const copy = readCopy(json);
  if (!held || (copy.log && copy.log.exportedAt > held.pc.exportedAt)) await takeExport(copy.log ?? noExportYet());
  const joined = joinCopy(held!.state, copy.state);
  await keep(() => savePhoneFiles(joined.files));
  open(held!.pc, joined);
  held!.log.addOwn(copy.own);
  await keep(async () => void (held && (await saveOwnFiles(held.log.own()))));
  unsent = true;
  revision++;
  await keepState();
  show();
}

/** The file didn't get to Drive: it still has to be sent. */
export async function sendingFailed(): Promise<void> {
  unsent = true;
  await keepState();
  show();
}

export async function forgetPhoneLog(): Promise<void> {
  held = null;
  unsent = false;
  await keep(forgetLog);
  show();
}
