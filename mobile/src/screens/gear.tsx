import { useMemo, useState } from "react";
import { BalanceCard } from "@/components/gear/BalanceCard";
import { GearCard } from "@/components/gear/GearCard";
import { ResultCard } from "@/components/gear/ResultCard";
import { GROUPS, type TankChoice } from "@/components/gear/shared";
import { YouStrip } from "@/components/gear/YouStrip";
import { useLang, useT } from "@/lib/i18n/useLang";
import { type Kit, type Water, WATERS } from "@/lib/kit";
import { type DiveRecord } from "@/lib/record";
import { estimateWeighting } from "@/lib/weighting";

/** Your sets and the lead each needs, worked out on the phone as on the PC; the gear is changed there. */
export function GearScreen({ kit, records }: { kit: Kit; records: DiveRecord[] }) {
  const t = useT();
  const lang = useLang();
  const [setId, setSetId] = useState<string | null>(null);
  const [waterChoice, setWaterChoice] = useState<Water | null>(null);
  const [tank, setTank] = useState<TankChoice>("own");
  const set = kit.sets.find((s) => s.id === setId) ?? kit.sets[0] ?? null;
  const water = waterChoice ?? set?.water ?? "salt";
  // Every water at once, so the result can show the difference between them.
  const byWater = useMemo(
    () => (set ? Object.fromEntries(WATERS.map((w) => [w, estimateWeighting(kit, records, set, w, undefined, tank === "own" ? null : tank, lang)])) : {}),
    [kit, records, set, tank, lang],
  );
  const estimate = byWater[water];
  const ownTank = set ? kit.items.find((i) => i.kind === "tank" && set.itemIds.includes(i.id)) : undefined;
  const hasTank = tank !== "own" || !!ownTank;
  const inSet = set ? kit.items.filter((i) => set.itemIds.includes(i.id)) : kit.items;
  const parts = estimate?.parts ?? [];

  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div className="page-head">
        <h1>{t("nav.gear")}</h1>
      </div>

      <YouStrip kit={kit} you={parts.find((p) => !p.itemId)} water={water} />

      {kit.sets.length > 1 && (
        <div className="tabs set-tabs" role="tablist" aria-label={t("gearPage.sets")}>
          {kit.sets.map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={s.id === set?.id}
              onClick={() => {
                setSetId(s.id);
                setWaterChoice(null);
              }}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}

      {set ? (
        <span className="secondary">
          <strong>{set.name}</strong>
          {[
            set.ballastKg !== undefined ? t("gearPage.usualLead", { kg: set.ballastKg }) : null,
            set.water ? t("gearPage.meantFor", { water: t(`water.long.${set.water}`) }) : null,
            set.notes,
          ]
            .filter(Boolean)
            .map((x) => ` · ${x}`)
            .join("")}
        </span>
      ) : (
        <div className="notice">{t("phone.noSets")}</div>
      )}

      {set && estimate && (
        <div className="balance-grid">
          <ResultCard estimate={estimate} hasTank={hasTank} set={set} byWater={byWater} />
          <BalanceCard estimate={estimate} hasTank={hasTank} water={water} setWater={setWaterChoice} tank={tank} setTank={setTank} ownTank={ownTank} />
        </div>
      )}

      <section className="stack" style={{ gap: "0.75rem" }} aria-labelledby="items-h">
        <h2 id="items-h" style={{ margin: 0 }}>
          {set ? t("items.inSet") : t("items.yours")}
        </h2>
        {!kit.items.length && <p className="muted">{t("phone.noGear")}</p>}
        {GROUPS.map((g) => {
          const items = inSet.filter((i) => g.kinds.includes(i.kind));
          return items.length ? (
            <div key={g.title} className="stack" style={{ gap: "0.5rem" }}>
              <h3 className="group-title">{t(g.title)}</h3>
              <div className="gear-grid">
                {items.map((item) => (
                  <GearCard key={item.id} item={item} part={parts.find((p) => p.itemId === item.id)} />
                ))}
              </div>
            </div>
          ) : null;
        })}
      </section>

      <p className="muted" style={{ margin: 0 }}>
        {t("phone.estimate")}
      </p>
    </div>
  );
}
