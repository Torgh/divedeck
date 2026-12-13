import { Icon } from "@/components/Icons";
import { LanguagePicker } from "@/components/LanguagePicker";
import { useT } from "@/lib/i18n/useLang";
import type { DriveState } from "../driveState";
import { SignInNotice, How } from "./notices";

export function Welcome({ onImport, onDrive, drive }: { onImport: () => void; onDrive?: () => void; drive: DriveState | null }) {
  const t = useT();
  // The Drive build fetches the file by itself: while the first check runs, only say so.
  const waiting = !!drive && (drive.syncing || !drive.checkedAt);
  const offline = !!drive && !waiting && drive.ok === false && !drive.signIn;
  return (
    <div className="welcome">
      <div className="stack welcome-intro">
        <img src="./icon.svg" alt="" width={56} height={56} />
        <h1>{t("phone.welcome")}</h1>
        <p className="secondary" style={{ margin: 0 }}>
          {t("phone.welcomeText")} {drive ? t("phone.welcomeDrive") : <How />}
        </p>
      </div>
      {drive?.signIn && <SignInNotice />}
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
      {/* At the bottom, in reach of a thumb: the language, then the buttons, the main one last. */}
      <div className="stack welcome-bottom">
        <LanguagePicker phone compact />
        <div className="stack actions-stack">
          {/* Also while Drive is asked: the file can always be opened by hand. */}
          <button type="button" className={`button ${onDrive && !waiting ? "" : "primary"}`} onClick={onImport}>
            {t("phone.importFile")}
          </button>
          {onDrive && !waiting && (
            <button type="button" className="button primary" onClick={onDrive}>
              {t("phone.fromDrive")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
