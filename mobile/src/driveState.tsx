import { useState } from "react";
import { formatDate, localTime } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/useLang";

/** The Drive build's sync: the last check, whether it worked, a sign-in Google turned down, the last send. */
export interface DriveState {
  syncing: boolean;
  sending?: boolean;
  checkedAt?: string;
  ok?: boolean;
  signIn?: boolean;
  sentAt?: string;
  /** No file from a PC on Drive: the phone keeps its own copy there. */
  alone?: boolean;
  /** When a copy that isn't this phone's was written: to restore, or to join with the log here. */
  copyAt?: string;
}

const DRIVE_STATE = "divedeck-drive-state";

function readDriveState(): DriveState {
  try {
    return { syncing: false, ...(JSON.parse(localStorage.getItem(DRIVE_STATE) ?? "{}") as Partial<DriveState>) };
  } catch {
    return { syncing: false };
  }
}

/** The Drive build's sync state, kept on the phone (all but whether a check is running now). */
export function useDriveState(): [DriveState, (change: Partial<DriveState>) => void] {
  const [state, setState] = useState<DriveState>(readDriveState);
  const change = (change: Partial<DriveState>) =>
    setState((prev) => {
      const next = { ...prev, ...change };
      try {
        const { syncing: _, ...kept } = next;
        localStorage.setItem(DRIVE_STATE, JSON.stringify(kept));
      } catch {
        // not kept: shown until the app closes
      }
      return next;
    });
  return [state, change];
}

/** The header in the Drive build: when the file was last checked, amber when the last check failed. */
export function DriveLive({ state }: { state: DriveState }) {
  const t = useT();
  const lang = useLang();
  const at = state.checkedAt ? localTime(state.checkedAt) : null;
  const today = at?.slice(0, 10) === localTime(new Date().toISOString())?.slice(0, 10);
  const when = at ? (today ? at.slice(11, 16) : formatDate(at, true, lang)) : null;
  const good = state.ok !== false && !state.signIn;
  return (
    <>
      <span className={`status ${good ? "" : "offline"}`}>
        <span className={`dot ${good ? "good" : "warning"}`} />
        <strong>{state.syncing ? t("phone.checking") : state.signIn ? t("phone.signInShort") : good ? t("phone.driveShort") : t("nav.offline")}</strong>
      </span>
      {when && <span>{t("phone.checkedAt", { when })}</span>}
    </>
  );
}
