import { Icon } from "@/components/Icons";
import { LanguagePicker } from "@/components/LanguagePicker";
import { useLang, useT } from "@/lib/i18n/useLang";
import { formatDate, localTime } from "@/lib/format";
import type { DriveState } from "../driveState";
import { SignInNotice, How } from "./notices";

export function Welcome({ onReconnect, reconnecting, onImport, onByHand, onSamples, onDrive, onRestore, drive }: { onReconnect?: () => void; reconnecting: boolean; onImport: () => void; onByHand: () => void; onSamples: () => void; onDrive?: () => void; onRestore: () => void; drive: DriveState | null }) {
  const t = useT();
  const lang = useLang();
  const copyAt = !drive?.syncing && drive?.copyAt;
  // The Drive build fetches the file by itself: while the first check runs, only say so.
  const waiting = !!drive && (drive.syncing || !drive.checkedAt);
  const offline = !!drive && !waiting && drive.ok === false && !drive.signIn;
  return (
    <div className="welcome">
      <div className="stack welcome-intro">
        <img src="./icon.svg" alt="" width={56} height={56} />
        <h1>{t("phone.welcome")}</h1>
        <p className="secondary" style={{ margin: 0 }}>
          {t("phone.welcomeText")} {drive && t("phone.welcomeDrive")}
        </p>
      </div>
      {drive?.signIn && <SignInNotice onReconnect={onReconnect} reconnecting={reconnecting} />}
      {waiting && (
        <div className="state-card" role="status">
          <span className="spinner" aria-hidden="true" />
          <span>{t("phone.fetching")}</span>
        </div>
      )}
      {offline && (
        <div className="state-card warn" role="status">
          {Icon.alert}
          <span>{t("phone.welcomeOffline")}</span>
        </div>
      )}
      {/* Without Drive the phone's own start comes first: the PC isn't needed for anything here. */}
      {!drive && (
        <section className="stack actions-stack" aria-labelledby="start-h">
          <h2 id="start-h">{t("phone.startHere")}</h2>
          <button type="button" className="button primary" onClick={onImport}>
            {t("phone.importUddf")}
          </button>
          <button type="button" className="button" onClick={onByHand}>
            {t("phone.addByHand")}
          </button>
          <div className="row more-starts">
            <button type="button" className="link-button" onClick={onImport}>
              {t("phone.backupRestore")}
            </button>
            {/* Not on a Drive phone: what is loaded there goes to the diver's own log on the PC. */}
            <button type="button" className="link-button" onClick={onSamples}>
              {t("start.samples")}
            </button>
          </div>
        </section>
      )}
      {/* The log that already is somewhere: from Drive where it is connected, else the PC's file. */}
      <section className="stack actions-stack" aria-labelledby={drive ? undefined : "pc-h"}>
        {!drive && (
          <>
            <h2 id="pc-h">{t("phone.withPc")}</h2>
            <p className="secondary">
              <How />
            </p>
          </>
        )}
        {copyAt && (
          <button type="button" className="button primary" onClick={onRestore}>
            {t("phone.copyRestore", { date: formatDate(localTime(copyAt), true, lang) })}
          </button>
        )}
        {onDrive && !waiting && (
          <button type="button" className={`button ${copyAt ? "" : "primary"}`} onClick={onDrive}>
            {t("phone.fromDrive")}
          </button>
        )}
        {/* Also while Drive is asked: the file can always be opened by hand. */}
        <button type="button" className={`button ${drive && waiting ? "primary" : ""}`} onClick={onImport}>
          {t("phone.importFile")}
        </button>
        {!drive && (
          <a className="button" href="#/drive">
            {t("storage.connect")}
          </a>
        )}
      </section>
      {/* The PC isn't needed to start: a dive computer's file, or a dive typed in. */}
      {drive && (
        <div className="stack without-pc">
          <span className="secondary">{t("phone.withoutPc")}</span>
          <div className="row">
            <button type="button" className="link-button" onClick={onImport}>
              {t("phone.importUddf")}
            </button>
            <button type="button" className="link-button" onClick={onByHand}>
              {t("phone.addByHand")}
            </button>
            <button type="button" className="link-button" onClick={onImport}>
              {t("phone.backupRestore")}
            </button>
          </div>
        </div>
      )}
      <div className="welcome-bottom">
        <LanguagePicker phone compact />
      </div>
    </div>
  );
}
