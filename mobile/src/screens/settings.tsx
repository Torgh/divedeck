import { LanguagePicker } from "@/components/LanguagePicker";
import { ThemePicker } from "@/components/ThemePicker";
import { UnitsPicker } from "@/components/UnitsPicker";
import { useT } from "@/lib/i18n/useLang";

/** How the app looks and speaks on this phone; boat mode first, the one switched on the way to a dive. */
export function SettingsScreen({ boat, onBoat }: { boat: boolean; onBoat: (on: boolean) => void }) {
  const t = useT();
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
      <LanguagePicker phone />
      <ThemePicker phone />
      <UnitsPicker />
    </div>
  );
}
