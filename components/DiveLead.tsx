"use client";

import Link from "next/link";
import { useState } from "react";
import { SaveError, SaveStatus, useSaveState } from "@/components/SaveStatus";
import { useUnits } from "@/components/Units";
import { api } from "@/components/useLive";
import { useT } from "@/lib/i18n/useLang";
import { type Kit, type Water, WATERS, waterOf } from "@/lib/kit";
import { type DetailsPatch, type DiveDetails, WEIGHTINGS } from "@/lib/record";
import type { WeightingEstimate } from "@/lib/weighting";

type KitView = Kit & { estimates?: Record<string, Record<Water, WeightingEstimate>> };

/**
 * The lead on a dive, saved as it is chosen: the set, the lead carried, how it felt and the water, what
 * the dive says against the estimate, and whether it corrects the estimate at all.
 */
export function DiveLead({ id, details: d, site, kit, onChanged }: { id: string; details: DiveDetails; site: string | null; kit: KitView | null; onChanged: () => void }) {
  const t = useT();
  const { show } = useUnits();
  const saving = useSaveState();
  const [lead, setLead] = useState(d.ballastKg?.toString() ?? "");
  const save = (patch: DetailsPatch) =>
    saving.run(async () => {
      await api(`/api/dives/${id}`, "PATCH", patch);
      onChanged();
    });
  const siteWater = kit ? (waterOf(kit, {}, site)?.water ?? null) : null;
  const water = d.water ?? siteWater;
  const estimate = d.gearSetId && water ? kit?.estimates?.[d.gearSetId]?.[water] : undefined;
  const says = estimate?.calibrationDives.find((x) => x.id === id);
  const usual = kit?.sets.find((s) => s.id === d.gearSetId)?.ballastKg;

  return (
    <section className="card stack" aria-labelledby="lead-card-h">
      <div className="card-head">
        <h2 id="lead-card-h">{t("diveLead.title")}</h2>
        <SaveStatus state={saving.state} />
      </div>
      <div className="went-grid">
        <span className="muted">{t("details.gearSet")}</span>
        <select className="small-input" style={{ width: "auto", maxWidth: "100%" }} value={d.gearSetId ?? ""} onChange={(e) => void save({ gearSetId: e.target.value || null })} aria-label={t("details.gearSet")}>
          <option value="">{kit?.sets.length ? t("details.noSet") : t("details.noSetsYet")}</option>
          {kit?.sets.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <span className="muted">{t("details.lead")}</span>
        <input
          className="small-input"
          inputMode="decimal"
          value={lead}
          onChange={(e) => setLead(e.target.value)}
          onBlur={() => {
            const v = lead.trim().replace(",", ".");
            if (v === (d.ballastKg?.toString() ?? "")) return;
            if (v && !(Number(v) >= 0))
              return void saving.run(async () => {
                throw new Error(t("details.badLead"));
              });
            void save({ ballastKg: v ? Number(v) : null });
          }}
          placeholder={usual !== undefined ? t("details.usually", { kg: usual }) : "kg"}
          aria-label={t("details.lead")}
        />
        <span className="muted">{t("details.felt")}</span>
        <div className="chips" role="group" aria-label={t("details.felt")}>
          {WEIGHTINGS.map((w) => (
            <button key={w} type="button" className="chip" aria-pressed={d.weighting === w} onClick={() => void save({ weighting: d.weighting === w ? null : w })}>
              {t(`feel.${w}`)}
            </button>
          ))}
        </div>
        <span className="muted">{t("details.water")}</span>
        <div className="chips" role="group" aria-label={t("details.water")}>
          {WATERS.map((w) => (
            <button key={w} type="button" className="chip" aria-pressed={water === w} onClick={() => void save({ water: d.water === w || (!d.water && siteWater === w) ? null : w })}>
              {t(`water.name.${w}`)}
              {!d.water && siteWater === w ? ` · ${t("diveLead.fromSite")}` : ""}
            </button>
          ))}
        </div>
      </div>
      {estimate && estimate.leadKg !== null && (
        <p className="secondary" style={{ margin: 0 }}>
          {says && !says.ignored
            ? t("diveLead.says", { says: show("weight", says.suggestsKg), estimate: show("weight", estimate.leadKg), water: t(`water.long.${estimate.water}`) })
            : t("diveLead.estimate", { estimate: show("weight", estimate.leadKg), water: t(`water.long.${estimate.water}`) })}{" "}
          <Link href="/gear">{t("diveLead.gearPage")}</Link>
        </p>
      )}
      {d.ballastKg !== undefined && d.weighting && d.gearSetId && (
        <label className="check-row">
          <input type="checkbox" checked={!d.weightingIgnored} disabled={saving.state.kind === "saving"} onChange={(e) => void save({ weightingIgnored: e.target.checked ? null : true })} />
          <span>
            <strong>{t("diveLead.count")}</strong>
            <span className="muted"> · {t("diveLead.countHelp")}</span>
          </span>
        </label>
      )}
      <SaveError state={saving.state} />
    </section>
  );
}
