/**
 * The phone's own copy of its log on Google Drive, for a diver without DiveDeck on a PC. It is the very
 * file the phone sends to a PC (phoneDives.ts), so a PC connected later takes it in as usual; a new or
 * emptied phone reads it back here. A backup the diver saves as a file is the same.
 * A log that came from a PC by file goes along whole (`log`), as its changes alone couldn't bring it back.
 */

import { type DiveDeckExport, ExportFileError, readExport } from "./exportFile";
import { changeKey, type PhoneChange, sentCopy } from "./phoneChanges";
import { isPhoneDives, PHONE_DIVES_VERSION, type PhoneDives, type PhoneFile, readPhoneChanges } from "./phoneDives";
import type { OwnFiles } from "./phoneLog";
import type { PhoneState } from "./phoneSync";

export interface PhoneCopy {
  /** The PC's export the phone had, when it had one. */
  log: DiveDeckExport | null;
  state: PhoneState;
  /** The dives in its bin and the earlier versions of what was filled in. */
  own: OwnFiles;
  /** Holds only what waited for the PC: of little use on a phone without the PC's log. */
  partial: boolean;
}

/** The file for Drive with the PC's export the changes were made on, and what only the phone has (its bin). */
export const withLog = (file: PhoneDives, pc: DiveDeckExport, own: OwnFiles = {}): PhoneDives & { log?: DiveDeckExport; own?: OwnFiles } => ({
  ...file,
  ...(pc.exportedAt ? { log: pc } : {}),
  ...(Object.keys(own).length ? { own } : {}),
});

/** Only what the app itself writes there: a file on Drive could hold anything. */
function readOwn(own: unknown): OwnFiles {
  if (typeof own !== "object" || own === null) return {};
  return Object.fromEntries(
    Object.entries(own).filter(([name, text]) => {
      if (!/^(bin|history)\/[\w][\w .-]*$/.test(name) || typeof text !== "string") return false;
      try {
        return typeof JSON.parse(text) === "object";
      } catch {
        return false;
      }
    }),
  ) as OwnFiles;
}

export function readCopy(json: unknown): PhoneCopy {
  if (!isPhoneDives(json)) throw new ExportFileError("This isn't a file from the DiveDeck phone app. On the phone, use Import & backup → Send to PC.");
  const { version, files, log, own } = json as { version?: unknown; files?: unknown; log?: unknown; own?: unknown };
  if (typeof version === "number" && version > PHONE_DIVES_VERSION) throw new ExportFileError("This export comes from a newer DiveDeck. Update the phone app, then import it again.");
  const { changes, sentAt, baseAt } = readPhoneChanges(json);
  const text = (v: unknown) => typeof v === "string";
  return {
    log: log ? readExport(log) : null,
    own: readOwn(own),
    partial: !!baseAt && !log,
    state: {
      files: (Array.isArray(files) ? files : []).filter((f): f is PhoneFile => text(f?.fileName) && text(f?.sha256) && text(f?.importedAt) && text(f?.data)),
      changes,
      // A PC may have taken this very file: then its next export says so, and these no longer wait.
      sent: sentAt ? [sentCopy(changes, sentAt)] : [],
    },
  };
}

/** This phone's log with a copy added to it; where both changed the same thing, the later change counts. */
export function joinCopy(state: PhoneState, copy: PhoneState): PhoneState {
  const files = new Map([...copy.files, ...state.files].map((f) => [f.sha256, f]));
  const changes = new Map<string, PhoneChange>();
  for (const c of [...copy.changes, ...state.changes]) {
    const seen = changes.get(changeKey(c));
    if (!seen || c.at >= seen.at) changes.set(changeKey(c), c);
  }
  const sent = new Map([...copy.sent, ...state.sent].map((s) => [s.at, s]));
  return { files: [...files.values()], changes: [...changes.values()], sent: [...sent.values()].sort((a, b) => a.at.localeCompare(b.at)) };
}
