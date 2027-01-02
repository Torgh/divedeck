import { useState } from "react";
import { LanguagePicker } from "@/components/LanguagePicker";
import { ThemePicker } from "@/components/ThemePicker";
import { UnitsPicker } from "@/components/UnitsPicker";
import { useT } from "@/lib/i18n/useLang";
import { canNotify } from "../notices";
import { PhoneAbout } from "../UpdateNotice";

/** How the app looks and speaks on this phone; boat mode first, the one switched on the way to a dive. */
export function SettingsScreen({
  boat,
  onBoat,
  reminders,
  onReminders,
  pcVersion,
}: {
  boat: boolean;
  onBoat: (on: boolean) => void;
  reminders: boolean;
  /** Answers false when Android doesn't allow them. */
  onReminders: (on: boolean) => Promise<boolean>;
  /** The DiveDeck on the PC that wrote its last file. */
  pcVersion?: string;
}) {
  const t = useT();
  const [denied, setDenied] = useState(false);
  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div className="page-head">
        <h1>{t("nav.settings")}</h1>
      </div>
      <section className="card stack" aria-labelledby="boat-h">
        <h2 id="boat-h" style={{ margin: 0 }}>
          {t("phone.boatTitle")}
        </h2>
        <label className="switch-row">
          <input type="checkbox" role="switch" checked={boat} onChange={(e) => onBoat(e.target.checked)} />
          <span>{t("phone.boatHelp")}</span>
        </label>
      </section>
      {canNotify() && (
        <section className="card stack" aria-labelledby="notices-h">
          <h2 id="notices-h" style={{ margin: 0 }}>
            {t("notices.title")}
          </h2>
          <label className="switch-row">
            <input type="checkbox" role="switch" checked={reminders} onChange={(e) => void onReminders(e.target.checked).then((ok) => setDenied(!ok))} />
            <span>{t("notices.help")}</span>
          </label>
          {denied && (
            <p className="error" role="alert" style={{ margin: 0 }}>
              {t("notices.denied")}
            </p>
          )}
        </section>
      )}
      <LanguagePicker phone />
      <ThemePicker phone />
      <UnitsPicker />
      <PhoneAbout pc={pcVersion} />
    </div>
  );
}
