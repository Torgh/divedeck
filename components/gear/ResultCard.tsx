import { useUnits } from "@/components/Units";
import { type GearSet, type Water, WATERS } from "@/lib/kit";
import { useT } from "@/lib/i18n/useLang";
import { correctionAsBuoyancy, MODEL_OFF_KG, type WeightingEstimate } from "@/lib/weighting";

/** From this far off on average, the model alone is not worth much: say so, and what would help. */

export function ResultCard({
  estimate,
  hasTank,
  set,
  byWater,
  onSetUsual,
}: {
  estimate: WeightingEstimate;
  hasTank: boolean;
  set: GearSet;
  /** The same set (and tank) in each water, to show the difference at a glance. */
  byWater: Partial<Record<Water, WeightingEstimate>>;
  /** Saves the estimate as the set's usual lead in its water; none where the kit can't be changed (the phone). */
  onSetUsual?: (kg: number, water: Water) => void;
}) {
  const { show } = useUnits();
  const t = useT();
  const total = estimate.parts.reduce((s, p) => s + p.kg, 0);
  const c = estimate.confidence;
  const offset = estimate.calibration?.offsetKg ?? 0;
  // As the balance beside it shows it, so one correction isn't two numbers.
  const correction = correctionAsBuoyancy(estimate) ?? 0;
  // Only for the set's own tank: a rental is for one trip, not what the set usually takes.
  const canSetUsual =
    !!onSetUsual && estimate.leadKg !== null && !estimate.rentalTank && (set.ballastKg !== estimate.leadKg || (set.water !== undefined && set.water !== estimate.water));
  const waters = WATERS.filter((w) => byWater[w]?.leadKg !== null && byWater[w]?.leadKg !== undefined);
  return (
    <section className="card result" aria-labelledby="lead-h">
      <h2 id="lead-h" className="eyebrow" style={{ margin: 0 }}>
        {[t("gear.result.lead"), t(`water.long.${estimate.water}`), estimate.rentalTank ? t(`weighting.rental.${estimate.rentalTank}.short`) : null].filter(Boolean).join(" · ")}
      </h2>
      <div className="lead">{estimate.leadKg === null ? "–" : show("weight", estimate.leadKg)}</div>
      {waters.length > 1 && (
        <p className="by-water" aria-label={t("gear.result.byWater")}>
          {waters.map((w, i) => (
            <span key={w}>
              {i > 0 && <span className="muted"> · </span>}
              {w === estimate.water ? (
                <strong>
                  {t(`water.name.${w}`)} {show("weight", byWater[w]!.leadKg!)}
                </strong>
              ) : (
                <span className="secondary">
                  {t(`water.name.${w}`)} {show("weight", byWater[w]!.leadKg!)}
                </span>
              )}
            </span>
          ))}
        </p>
      )}
      {(set.ballastKg !== undefined || canSetUsual) && (
        <div className="row" style={{ gap: "0.5rem", justifyContent: "space-between" }}>
          {set.ballastKg !== undefined && (
            <span>
              {set.water
                ? t("gear.result.usualIn", { kg: show("weight", set.ballastKg), water: t(`water.long.${set.water}`) })
                : t("gear.result.usual", { kg: show("weight", set.ballastKg) })}
            </span>
          )}
          {canSetUsual && (
            <button className="button small" type="button" onClick={() => onSetUsual!(estimate.leadKg!, estimate.water)}>
              {t("gear.result.setUsual", { kg: show("weight", estimate.leadKg!), water: t(`water.long.${estimate.water}`) })}
            </button>
          )}
        </div>
      )}
      <p style={{ margin: 0 }}>
        {estimate.leadKg === null
          ? t("gear.result.massFirst")
          : estimate.calibration
            ? t("gear.result.corrected", {
                n: estimate.calibration.dives,
                offset: `${correction > 0 ? "+" : ""}${show("weight", correction)}`,
              })
            : total < 0
              ? `${t("gear.result.sinks", { kg: show("weight", -total) })}${hasTank ? "" : ` ${t("gear.result.tankDecides")}`}`
              : t("gear.result.floats", { kg: show("weight", total) })}
      </p>
      {Math.abs(offset) >= MODEL_OFF_KG && (
        <p className="secondary" style={{ margin: 0, fontSize: "0.9rem" }}>
          {t("gear.result.modelOff", { kg: show("weight", Math.abs(correction)) })}
        </p>
      )}
      <div className="stack" style={{ gap: "0.35rem" }}>
        <div className="row" style={{ justifyContent: "space-between", fontSize: "0.85rem" }}>
          <strong>{t("gear.result.howSure")}</strong>
          <span className={`confidence ${c.level}`}>{t(`gear.result.level.${c.level}`)}</span>
        </div>
        <div className="meter" role="img" aria-label={t("gear.result.howSureAria", { level: t(`gear.result.level.${c.level}`), score: c.score })}>
          <span className={`confidence-fill ${c.level}`} style={{ width: `${c.score}%` }} />
        </div>
        <ul className="secondary" style={{ margin: "0.2rem 0 0", paddingLeft: "1.1rem", fontSize: "0.9rem" }}>
          {c.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
