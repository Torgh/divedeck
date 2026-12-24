import Link from "next/link";
import { useState } from "react";
import { FoldCard } from "@/components/FoldCard";
import { useUnits } from "@/components/Units";
import { api } from "@/components/useLive";
import { formatDate } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/useLang";
import type { WeightingEstimate } from "@/lib/weighting";

/** The dives behind the correction, each with what it says and a box to leave an odd one out. */
export function CalibrationCard({ estimate, onSaved }: { estimate: WeightingEstimate; onSaved: () => void }) {
  const { show } = useUnits();
  const t = useT();
  const lang = useLang();
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const dives = estimate.calibrationDives;
  if (!dives.length) return null;

  async function count(id: string, on: boolean) {
    setBusy(id);
    setFailure(null);
    try {
      await api(`/api/dives/${id}`, "PATCH", { weightingIgnored: on ? null : true });
      onSaved();
    } catch (err) {
      setFailure(t("gear.calib.saveFailed", { error: (err as Error).message }));
    } finally {
      setBusy(null);
    }
  }

  return (
    <FoldCard id="calib-h" title={t("gear.calib.title")}>
      <p className="secondary" style={{ fontSize: "0.9rem" }}>
        {t("gear.calib.help")}
      </p>
      <div style={{ overflowX: "auto" }}>
        <table className="log calib">
          <thead>
            <tr>
              <th>{t("gear.calib.dive")}</th>
              <th className="num">{t("gear.calib.lead")}</th>
              <th>{t("gear.calib.felt")}</th>
              <th className="num">{t("gear.calib.says")}</th>
              <th className="num">{t("gear.calib.count")}</th>
            </tr>
          </thead>
          <tbody>
            {dives.map((d) => {
              const label = formatDate(d.start, true, lang);
              return (
                <tr key={d.id} className={d.ignored ? "ignored" : undefined}>
                  <td>
                    <Link href={`/dives/${d.id}`} title={label} style={{ whiteSpace: "nowrap" }}>
                      {formatDate(d.start, false, lang)}
                    </Link>
                    <span className="muted" style={{ fontSize: "0.85rem" }}>
                      {" · "}
                      {[t(`water.name.${d.water}`), d.sameSet ? null : t("gear.calib.otherSet", { set: d.set.name })].filter(Boolean).join(" · ")}
                    </span>
                  </td>
                  <td className="num">{show("weight", d.ballastKg)}</td>
                  <td>{t(`feel.${d.weighting}`)}</td>
                  <td className="num">
                    <strong>{show("weight", d.suggestsKg)}</strong>
                  </td>
                  <td className="num">
                    <label className="tap">
                      <input
                      type="checkbox"
                      checked={!d.ignored}
                      disabled={busy !== null}
                      aria-label={t("gear.calib.countAria", { dive: label })}
                      onChange={(e) => void count(d.id, e.target.checked)}
                      />
                    </label>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!estimate.calibration && <p className="muted">{t("gear.calib.none")}</p>}
      {failure && (
        <span role="alert" style={{ color: "var(--critical)" }}>
          {failure}
        </span>
      )}
    </FoldCard>
  );
}
