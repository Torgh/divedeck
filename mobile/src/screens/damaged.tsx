import { Icon } from "@/components/Icons";
import { useT } from "@/lib/i18n/useLang";

/** The log is on the phone but can't be read: said plainly, as an empty app looks like a lost log and starting afresh would make it one. */
export function Damaged({ reason, onRestore, onSave, onGoOn }: { reason: string; onRestore: () => void; onSave: () => void; onGoOn: () => void }) {
  const t = useT();
  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div className="page-head">
        <h1>{t("phone.damagedTitle")}</h1>
      </div>
      <div className="state-card warn" role="alert">
        {Icon.alert}
        <span>{t("phone.damagedText")}</span>
      </div>
      <pre className="screen-error">{reason}</pre>
      <div className="stack actions-stack">
        <button type="button" className="button primary" onClick={() => window.location.reload()}>
          {t("phone.screenRetry")}
        </button>
        <button type="button" className="button" onClick={onRestore}>
          {t("phone.damagedRestore")}
        </button>
        <button type="button" className="button" onClick={onSave}>
          {t("phone.damagedSave")}
        </button>
        <button type="button" className="button" onClick={onGoOn}>
          {t("phone.damagedGoOn")}
        </button>
      </div>
      <p className="secondary" style={{ margin: 0 }}>
        {t("phone.damagedHelp")}
      </p>
    </div>
  );
}
