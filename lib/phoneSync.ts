/**
 * The phone's side of keeping the log the same on the phone and the PC: what the phone keeps next to
 * the PC's export, what it sends, and what stays waiting when a newer export comes.
 */

import type { DiveDeckExport } from "./exportFile";
import { changesSince, type LogContent, onCopy, type PhoneChange, readChanges, type SentCopy, sentCopy } from "./phoneChanges";
import { buildPhoneDives, type PhoneDives, type PhoneFile, stillOnPhone, withPhoneDives } from "./phoneDives";
import { applyDiveEdits, applyTripEdits, type PhoneEdits } from "./phoneEdits";

export interface PhoneState {
  /** UDDF files imported on the phone that the PC doesn't hold yet. */
  files: PhoneFile[];
  changes: PhoneChange[];
  /** What was sent and not yet confirmed by an export, oldest first. */
  sent: SentCopy[];
}

/** Enough for a few days on a boat, sending after each change of heart. */
const SENT_KEEP = 10;

export const emptyState = (): PhoneState => ({ files: [], changes: [], sent: [] });

/** The log before the phone's own changes: the PC's export with the dives imported here. */
export const baseOf = (pc: DiveDeckExport, files: PhoneFile[]): LogContent => ({ dives: withPhoneDives(pc.dives, files).dives, trips: pc.trips, kit: pc.kit });

/** The file for the PC, and the state that remembers what went in it. */
export function packForPc(state: PhoneState, pc: DiveDeckExport, at: string): { file: PhoneDives; state: PhoneState } {
  return { file: buildPhoneDives(state.files, at, state.changes, pc.exportedAt, state.sent.map((s) => s.at)), state: { ...state, sent: [...state.sent, sentCopy(state.changes, at)].slice(-SENT_KEEP) } };
}

/**
 * What still waits once a newer export is here. When the export says which of the phone's files it
 * holds, everything in that file is the PC's now: only what changed on the phone since stays a change.
 */
export function takeNewer(state: PhoneState, next: DiveDeckExport): PhoneState {
  const copy = state.sent.find((s) => s.at === next.fromPhoneAt);
  return {
    files: stillOnPhone(state.files, next.dives).filter((f) => !copy || f.importedAt > copy.at),
    changes: onCopy(state.changes, copy),
    sent: copy ? state.sent.filter((s) => s.at > copy.at) : state.sent,
  };
}

/** Changes kept by a phone app from before it could edit everything (details and ticks). */
export function fromOldEdits(edits: PhoneEdits, pc: DiveDeckExport, files: PhoneFile[], at: string): PhoneChange[] {
  const base = baseOf(pc, files);
  return changesSince(base, { ...base, dives: applyDiveEdits(base.dives, edits), trips: applyTripEdits(base.trips, edits) }, []).map((c) => ({ ...c, at }));
}

/** Reads what the phone stored, skipping what is broken. */
export function readState(json: unknown, files: PhoneFile[]): PhoneState {
  const { changes, sent } = (typeof json === "object" && json !== null ? json : {}) as { changes?: unknown; sent?: unknown };
  const copies = Array.isArray(sent) ? (sent as SentCopy[]).filter((s) => typeof s?.at === "string" && typeof s.docs === "object" && s.docs !== null) : [];
  return { files, changes: readChanges(changes), sent: copies };
}
