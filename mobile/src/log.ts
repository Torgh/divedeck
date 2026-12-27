import { useSyncExternalStore } from "react";
import { type DiveDeckExport, noExportYet } from "@/lib/exportFile";
import type { LogContent } from "@/lib/phoneChanges";
import { type PhoneFile, withPhoneDives } from "@/lib/phoneDives";
import { type OwnFiles, PhoneLog } from "@/lib/phoneLog";
import { joinCopy, readCopy, withLog } from "@/lib/phoneCopy";
import { baseOf, emptyState, fromOldEdits, packForPc, type PhoneState, takeNewer } from "@/lib/phoneSync";
import { forgetLog, loadLog, loadOldEdits, loadOwnFiles, loadPhoneFiles, loadState, saveLog, saveOwnFiles, savePhoneFiles, saveState } from "./storage";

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

/** Reads what is stored on the phone; once, at the start. */
export async function loadPhoneLog(): Promise<void> {
  const [pc, files, own] = await Promise.all([loadLog(), loadPhoneFiles(), loadOwnFiles()]);
  if (!pc) {
    view = null;
    for (const l of listeners) l();
    return;
  }
  const stored = await loadState(files);
  const old = await loadOldEdits();
  unsent = stored.unsent;
  let state: PhoneState = stored;
  if (old) {
    state = { ...stored, changes: fromOldEdits(old, pc, files, new Date().toISOString()) };
    unsent = true;
  }
  open(pc, state, own);
  if (old) await saveState({ ...held!.state, unsent }, true);
  show();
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

/** The file for the PC with everything that waits (`whole`: with the PC's export too, a copy to restore from); remembered as sent, so its confirmation is recognised. */
export async function packLog(at: string, whole = false): Promise<string> {
  if (!held) throw new Error("No log on this phone yet.");
  const packed = packForPc(held.state, held.pc, at);
  held.state = packed.state;
  held.log.noteSent(packed.state.sent);
  unsent = false;
  await keepState();
  show();
  return JSON.stringify(whole ? withLog(packed.file, held.pc, held.log.own()) : packed.file);
}

/** Reads back a copy from Drive: the whole log on a phone without one, else added to the log here. */
export async function takeCopy(json: unknown): Promise<void> {
  const copy = readCopy(json);
  if (!held || (copy.log && copy.log.exportedAt > held.pc.exportedAt)) await takeExport(copy.log ?? noExportYet());
  const joined = joinCopy(held!.state, copy.state);
  await keep(() => savePhoneFiles(joined.files));
  open(held!.pc, joined);
  held!.log.addOwn(copy.own);
  await keep(async () => void (held && (await saveOwnFiles(held.log.own()))));
  unsent = true;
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
