"use client";

import { useState } from "react";
import { onTabKey, useOpenTabInView } from "@/components/Tabs";
import { useLive } from "@/components/useLive";
import { useT } from "@/lib/i18n/useLang";
import type { GearKind, GearSet, Water } from "@/lib/kit";
import { BalanceCard } from "@/components/gear/BalanceCard";
import { CalibrationCard } from "@/components/gear/CalibrationCard";
import { EMPTY_ITEM, type ItemForm } from "./_parts/ItemEditor";
import { ItemsSection } from "./_parts/ItemsSection";
import { MakeItSure } from "./_parts/MakeItSure";
import { ResultCard } from "@/components/gear/ResultCard";
import { SetEditor } from "./_parts/SetEditor";
import { SitesCard } from "./_parts/SitesCard";
import { type Data, Failure, type TankChoice, useSave } from "@/components/gear/shared";
import { YouStrip } from "@/components/gear/YouStrip";

export default function GearPage() {
  const { data, error, loading, reload } = useLive<Data>("/api/kit");
  const t = useT();
  const [setId, setSetId] = useState<string | null>(null);
  const [waterChoice, setWaterChoice] = useState<Water | null>(null);
  const [tank, setTank] = useState<TankChoice>("own");
  const [editingItem, setEditingItem] = useState<ItemForm | null>(null);
  const [editingSet, setEditingSet] = useState<GearSet | "new" | null>(null);
  const [editYou, setEditYou] = useState(0);
  const { save, failure } = useSave();
  const setTabs = useOpenTabInView(setId ?? undefined);
  if (error && !data) return <div className="error" role="alert">{t("gearPage.loadFailed", { error })}</div>;
  if (!data) return <p className="muted">{t("gearPage.loading")}</p>;

  const set = data.sets.find((s) => s.id === setId) ?? data.sets[0] ?? null;
  const water = waterChoice ?? set?.water ?? "salt";
  const byWater = set ? (tank === "own" ? data.estimates[set.id] : data.rentalEstimates?.[set.id]?.[tank]) : undefined;
  const estimate = byWater?.[water];
  const ownTank = set ? data.items.find((i) => i.kind === "tank" && set.itemIds.includes(i.id)) : undefined;
  const hasTank = tank !== "own" || !!ownTank;
  const you = estimate?.parts.find((p) => !p.itemId);
  const addItem = (kind: GearKind = "suit") => setEditingItem({ ...EMPTY_ITEM, kind, material: "aluminium" });
  // Before the first set, the gear comes first: a set is put together from it.
  const items = <ItemsSection kit={data} set={set} parts={estimate?.parts ?? []} editing={editingItem} setEditing={setEditingItem} onSaved={reload} />;

  return (
    <div className={`stack ${loading ? "loading" : ""}`} style={{ gap: "1.25rem" }}>
      <div className="page-head">
        <h1>{t("nav.gear")}</h1>
        <div className="row page-actions" style={{ gap: "0.5rem" }}>
          <button className={`button ${data.items.length ? "" : "primary"}`} type="button" onClick={() => addItem()}>
            {t("gearPage.addGear")}
          </button>
          <button className={`button ${data.items.length ? "primary" : ""}`} type="button" onClick={() => setEditingSet("new")}>
            {t("gearPage.newSet")}
          </button>
        </div>
      </div>

      <YouStrip key={editYou} kit={data} you={you} water={water} startEditing={editYou > 0} onSaved={reload} />

      {!data.sets.length && !editingSet && (
        <div className="notice">
          <strong>{t("gearPage.orderTitle")}</strong> {t("gearPage.order")}
        </div>
      )}
      {!data.sets.length && items}

      {data.sets.length > 0 && <div className="tabs set-tabs" ref={setTabs}>
        <div role="tablist" aria-label={t("gearPage.sets")} onKeyDown={onTabKey}>
          {data.sets.map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              id={`set-${s.id}`}
              aria-selected={s.id === set?.id}
              tabIndex={s.id === set?.id ? 0 : -1}
              aria-controls={estimate ? "set-panel" : undefined}
              onClick={() => {
                setSetId(s.id);
                setWaterChoice(null);
                setEditingSet(null);
              }}
            >
              {s.name} <span className="muted">· {t("gearPage.items", { n: s.itemIds.length })}</span>
            </button>
          ))}
        </div>
        <button type="button" className="new-set" onClick={() => setEditingSet("new")}>
          + {t("gearPage.newSet")}
        </button>
      </div>}

      {editingSet && (
        <SetEditor
          key={editingSet === "new" ? "new" : editingSet.id}
          kit={data}
          initial={editingSet === "new" ? null : editingSet}
          onDone={(id) => {
            setEditingSet(null);
            if (id !== undefined) setSetId(id || null);
            reload();
          }}
        />
      )}

      {set && !editingSet && (
        <div className="row" style={{ justifyContent: "space-between" }}>
          <span className="secondary">
            {[
              set.ballastKg !== undefined ? t("gearPage.usualLead", { kg: set.ballastKg }) : null,
              set.water ? t("gearPage.meantFor", { water: t(`water.long.${set.water}`) }) : null,
              set.notes,
              set.forNewDives ? t("setEditor.forNewDives") : null,
            ]
              .filter(Boolean)
              .join(" · ") || t("gearPage.noUsual")}
          </span>
          <button className="button small" type="button" onClick={() => setEditingSet(set)}>
            {t("gearPage.editSet")}
          </button>
        </div>
      )}

      {!set && !editingSet && data.items.length > 0 && (
        <div className="notice row" style={{ justifyContent: "space-between" }}>
          <span>{t("gearPage.noSet")}</span>
          <button className="button small" type="button" onClick={() => setEditingSet("new")}>
            {t("gearPage.createSet")}
          </button>
        </div>
      )}

      {set && estimate && (
        <div className="balance-grid" id="set-panel" role="tabpanel" aria-labelledby={`set-${set.id}`}>
          <BalanceCard estimate={estimate} hasTank={hasTank} water={water} setWater={setWaterChoice} tank={tank} setTank={setTank} ownTank={ownTank} />
          <ResultCard
            estimate={estimate}
            hasTank={hasTank}
            set={set}
            byWater={byWater ?? {}}
            onSetUsual={async (kg, w) => {
              if (await save({ sets: [{ id: set.id, ballastKg: kg, water: w }] })) reload();
            }}
          />
        </div>
      )}

      <Failure text={failure} />

      {set && estimate && <CalibrationCard estimate={estimate} onSaved={reload} />}

      {set && estimate && (
        <MakeItSure
          kit={data}
          set={set}
          estimate={estimate}
          hasTank={hasTank}
          onAddTank={() => addItem("tank")}
          onEditYou={() => setEditYou((n) => n + 1)}
          onSaved={reload}
        />
      )}

      {data.sets.length > 0 && items}

      <SitesCard data={data} onSaved={reload} />
    </div>
  );
}
