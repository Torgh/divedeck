import type { DiveDeckExport } from "@/lib/exportFile";
import { formatDate, localTime } from "@/lib/format";
import { rich } from "@/lib/i18n/rich";
import { useLang, useT } from "@/lib/i18n/useLang";
import type { DriveState } from "../driveState";
import { VersionGap } from "../UpdateNotice";
import { ReconnectButton, SignInNotice, How } from "./notices";

/** What was imported, getting a newer export, and the dives imported here on their way to the PC. */
export function FileScreen({
  log,
  onPhone,
  changes,
  drive,
  driveState,
  onDrive,
  onReconnect,
  reconnecting,
  onImport,
  onSend,
  backupAt,
  onBackup,
  onExport,
  onForget,
  samples,
  onRemoveSamples,
}: {
  log: DiveDeckExport;
  onPhone: number;
  changes: number;
  drive: string | null;
  driveState: DriveState;
  onDrive?: () => void;
  /** Signing in to Google again on the phone. */
  onReconnect?: () => void;
  reconnecting: boolean;
  onImport: () => void;
  onSend: () => void;
  /** When a backup was last saved as a file. */
  backupAt: string | null;
  onBackup: () => void;
  /** The log for other programs, through the share sheet. */
  onExport: (format: "csv" | "uddf") => void;
  onForget: () => void;
  /** The sample dives loaded here. */
  samples: number;
  onRemoveSamples: () => void;
}) {
  const t = useT();
  const lang = useLang();
  const waiting = onPhone > 0 || changes > 0;
  const at = (iso: string) => formatDate(localTime(iso), true, lang);
  // No PC and no Google Drive has this log.
  const onlyHere = !drive && !log.exportedAt;
  const driveLink = (
    <a className="button" href="#/drive">
      {t("storage.connect")}
    </a>
  );
  const pcPart = (
    <>
      {(log.exportedAt || onlyHere) && (
        <p style={{ margin: 0 }}>
          {!log.exportedAt ? t("phone.startedHere") : rich(
            t("phone.exportedOn", {
              date: at(log.exportedAt),
              dives: t("log.count", { n: log.dives.length }),
              trips: t("phone.trips", { n: log.trips.length }),
              units: t(log.units === "imperial" ? "phone.unitsImperial" : "phone.unitsMetric"),
            }),
            { b: (s) => <strong>{s}</strong> },
          )}
        </p>
      )}
      {drive ? (
        <>
          <p className="secondary" style={{ margin: 0 }}>
            {rich(t(driveState.alone ? "phone.driveAlone" : "phone.driveYours", { account: drive }), { b: (s) => <strong>{s}</strong> })}
          </p>
          {driveState.checkedAt && (
            <p className="secondary" style={{ margin: 0 }}>
              {driveState.ok ? t("phone.lastCheckOk", { date: at(driveState.checkedAt) }) : t("phone.lastCheckFailed", { date: at(driveState.checkedAt) })}
            </p>
          )}
        </>
      ) : (
        <p className="secondary" style={{ margin: 0 }}>
          {log.exportedAt ? t("phone.asThen") : null} <How />
        </p>
      )}
      {!!log.exportedAt && onPhone > 0 && <p style={{ margin: 0 }}>{rich(t("phone.onlyOnPhone", { n: onPhone }), { b: (s) => <strong>{s}</strong> })}</p>}
      {!!log.exportedAt && changes > 0 && <p style={{ margin: 0 }}>{rich(t("phone.changesOnPhone", { n: changes }), { b: (s) => <strong>{s}</strong> })}</p>}
      {drive && waiting && !driveState.sending && driveState.sentAt && <p className="secondary" style={{ margin: 0 }}>{t("phone.sentAt", { date: at(driveState.sentAt) })}</p>}
      <div className="row actions">
        {waiting && (
          <button type="button" className="button" onClick={onSend} disabled={driveState.sending}>
            {driveState.sending ? t("phone.sending") : t(drive && driveState.alone ? "phone.copySave" : "phone.send")}
          </button>
        )}
        {onDrive && (
          <button type="button" className="button" onClick={onDrive} disabled={driveState.syncing}>
            {driveState.syncing ? t("phone.checking") : t("phone.fromDrive")}
          </button>
        )}
        {!drive && !onlyHere && driveLink}
        {/* Also before Google turns it down; the notice above has its own. */}
        {onReconnect && !driveState.signIn && <ReconnectButton onReconnect={onReconnect} reconnecting={reconnecting} />}
      </div>
    </>
  );
  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div className="page-head">
        <h1>{t("phone.yourFile")}</h1>
      </div>
      <VersionGap pc={log.app} />
      {drive && driveState.signIn && <SignInNotice onReconnect={onReconnect} reconnecting={reconnecting} />}
      {drive && driveState.copyAt && (
        <div className="notice warning row" role="alert">
          <span>{t("phone.copyOther")}</span>
          <a className="button small" href="#/drive">
            {t("phone.driveShort")}
          </a>
        </div>
      )}
      <section className="card stack" aria-labelledby="import-h">
        <h2 id="import-h" style={{ margin: 0 }}>
          {t("nav.import")}
        </h2>
        <p className="secondary" style={{ margin: 0 }}>
          {t("phone.importHelp")}
        </p>
        <div className="row actions">
          <button type="button" className="button primary" onClick={onImport}>
            {t("import.choose")}
          </button>
        </div>
      </section>
      {!onlyHere && (
        <section className="card stack" aria-labelledby="pc-h">
          <h2 id="pc-h" style={{ margin: 0 }}>
            {t(log.exportedAt ? "phone.pcTitle" : "phone.driveShort")}
          </h2>
          {pcPart}
        </section>
      )}
      <section className="card stack" aria-labelledby="backup-h">
        <h2 id="backup-h" style={{ margin: 0 }}>
          {t("phone.backupTitle")}
        </h2>
        <p className="secondary" style={{ margin: 0 }}>
          {t("phone.backupHelp")}
        </p>
        <p style={{ margin: 0 }}>{backupAt ? t("phone.backupAt", { date: at(backupAt) }) : t("phone.backupNever")}</p>
        <div className="row actions">
          <button type="button" className="button" onClick={onBackup}>
            {t("phone.backupSave")}
          </button>
          <button type="button" className="button" onClick={onImport}>
            {t("phone.backupRestore")}
          </button>
          {/* A copy that keeps itself up to date. */}
          {onlyHere && driveLink}
        </div>
      </section>
      {/* A phone on its own: there if a PC ever comes, out of the way until then. */}
      {onlyHere && (
        <details className="card fold-card">
          <summary>
            <h2>{t("phone.withPc")}</h2>
          </summary>
          <div className="stack">{pcPart}</div>
        </details>
      )}
      {samples > 0 && (
        <section className="card stack">
          <p style={{ margin: 0 }}>{t("import.samplesInLog", { n: samples })}</p>
          <div className="row actions">
            <button type="button" className="button" onClick={onRemoveSamples}>
              {t("import.removeSamples")}
            </button>
          </div>
        </section>
      )}
      <section className="card stack" aria-labelledby="export-h">
        <h2 id="export-h" style={{ margin: 0 }}>
          {t("settings.exportLog")}
        </h2>
        <p className="secondary" style={{ margin: 0 }}>
          {t("settings.exportLogHelp")}
        </p>
        <div className="row actions">
          <button type="button" className="button" onClick={() => onExport("csv")}>
            {t("settings.exportCsv")}
          </button>
          <button type="button" className="button" onClick={() => onExport("uddf")}>
            {t("settings.exportUddf")}
          </button>
        </div>
      </section>
      <section className="danger-zone stack" style={{ gap: "0.5rem" }} aria-labelledby="remove-h">
        <h2 id="remove-h" className="visually-hidden">
          {t("phone.remove")}
        </h2>
        <p className="muted" style={{ margin: 0 }}>
          {t(drive ? "phone.removeHelpDrive" : onlyHere ? "phone.removeHelpHere" : "phone.removeHelp")}
        </p>
        <div className="row">
          <button type="button" className="button danger" onClick={onForget}>
            {t("phone.remove")}
          </button>
        </div>
      </section>
    </div>
  );
}
