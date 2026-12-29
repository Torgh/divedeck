"use client";

import Link from "next/link";
import { useState } from "react";
import type { BagItem, DocumentKind, DocumentStatus, PackingLine, SuitAdvice, TravelDocument, TripEmergency } from "@/lib/beforeTrip";
import { formatDate } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/useLang";
import type { ServiceStatus } from "@/lib/gearService";
import { type GearItem, type Water, WATERS } from "@/lib/kit";
import { api, useLive } from "./useLive";
import { useUnits } from "./Units";
import { SaveError, SaveStatus, useSaveState } from "./SaveStatus";
import { DocumentList, documentWarns, EmergencyCard, PackingChecklist, packedCount, ReadySection } from "./TripChecklists";

interface Ready {
  version: string;
  end: string | null;
  documents: { doc: TravelDocument; status: DocumentStatus }[];
  missing: DocumentKind[];
  packing: PackingLine[];
  bag: BagItem[];
  waterC: number | null;
  suits: SuitAdvice[];
  emergency: TripEmergency | null;
  packed: string[];
  gear: { sets: { id: string; name: string }[]; setId: string | null; chosen: boolean; water: Water | null; leadKg: number | null };
  service: { item: GearItem; due: string; status: ServiceStatus }[];
}

/** What is changed of the trip's gear: null goes back to the usual. */
type GearChoice = { gearSetId?: string | null; water?: Water | null };

/** What a trip still needs, and the packing list's ticks: asked for once, for every tab of the trip that shows it. */
export function useTripReady(tripId: string) {
  const [water, setWater] = useState("");
  const query = water.trim() && Number.isFinite(Number(water.replace(",", "."))) ? `?water=${Number(water.replace(",", "."))}` : "";
  const { data, reload } = useLive<Ready>(`/api/trips/${tripId}/ready${query}`);
  // Ticked here at once; saved on the trip, so the phone and the next visit have them too.
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const saving = useSaveState();
  const packed = new Set([...(data?.packed ?? []).filter((k) => ticks[k] !== false), ...Object.keys(ticks).filter((k) => ticks[k])]);
  const count = packedCount(data?.packing ?? [], packed);
  const docsWarn = !!data && (data.missing.length > 0 || data.documents.some((d) => documentWarns(d.status)));
  const toggle = (key: string) => {
    const done = !packed.has(key);
    setTicks((old) => ({ ...old, [key]: done }));
    void saving.run(() => api(`/api/trips/${tripId}/packed`, "PUT", { key, done })).then((ok) => ok || setTicks((old) => ({ ...old, [key]: !done })));
  };

  // Shown as chosen while it is saved and the list packed again.
  const [picked, setPicked] = useState<GearChoice>({});
  const setGear = (choice: GearChoice) => {
    setPicked(choice);
    void saving
      .run(async () => {
        await api(`/api/trips/${tripId}/gear`, "PUT", choice);
        await reload();
      })
      .finally(() => setPicked({}));
  };

  return { data, picked, water, setWater, packed, count, docsWarn, toggle, setGear, saving: saving.state };
}

/** The gear set taken on the trip and the water there: the packing list, the plan's lead and the dives logged there go by them. */
function TripGear({ gear, picked, onChange }: { gear: Ready["gear"]; picked: GearChoice; onChange: (choice: GearChoice) => void }) {
  const t = useT();
  const { show } = useUnits();
  const usual = gear.sets.find((s) => s.id === gear.setId);
  return (
    <div className="stack" style={{ gap: "0.5rem" }}>
      <div className="form">
        {gear.sets.length > 0 && (
          <label>
            {t("before.gearSet")}
            <select value={(picked.gearSetId === undefined ? gear.chosen && gear.setId : picked.gearSetId) || ""} onChange={(e) => onChange({ gearSetId: e.target.value || null })}>
              <option value="">{!gear.chosen && usual ? t("before.usualSetNamed", { set: usual.name }) : t("before.usualSet")}</option>
              {gear.sets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          {t("before.tripWater")}
          <select value={(picked.water === undefined ? gear.water : picked.water) ?? ""} onChange={(e) => onChange({ water: (e.target.value || null) as Water | null })}>
            <option value="">{t("before.waterUnknown")}</option>
            {WATERS.map((w) => (
              <option key={w} value={w}>
                {t(`water.name.${w}`)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {gear.leadKg !== null && gear.water && usual && (
        <p style={{ margin: 0 }}>{t("before.tripLead", { kg: show("weight", gear.leadKg), water: t(`water.long.${gear.water}`), set: usual.name })}</p>
      )}
      <p className="muted" style={{ margin: 0 }}>
        {t("before.gearHelp")}
      </p>
    </div>
  );
}

/** What the diver's own gear weighs together, for the airline's limit. */
function BagWeight({ bag }: { bag: BagItem[] }) {
  const t = useT();
  const { show } = useUnits();
  const total = bag.reduce((n, i) => n + (i.weightKg ?? 0), 0);
  const without = bag.filter((i) => i.weightKg === undefined);
  if (!bag.length) return null;
  return (
    <p style={{ margin: 0 }}>
      {total > 0 && <strong>{t("before.bagWeight", { kg: show("weight", total) })} </strong>}
      {without.length > 0 && (
        <span className="muted">
          {t("before.bagUnweighed", { items: without.map((i) => i.name).join(", ") })} <Link href="/gear">{t("nav.gear")}</Link>
        </span>
      )}
    </p>
  );
}

/** The packing list, ticked as the bag fills. */
export function TripPacking({ ready: { data, picked, packed, count, toggle, setGear, saving } }: { ready: ReturnType<typeof useTripReady> }) {
  const t = useT();
  if (!data) return null;
  return (
    <section className="card stack" aria-labelledby="packing-h">
      <div className="card-head">
        <h2 id="packing-h">{t("before.packing")}</h2>
        <span className="ready-aside">
          <span className="badge">{t("before.packedCount", { done: count.done, total: count.total })}</span>
          <SaveStatus state={saving} />
        </span>
      </div>
      <SaveError state={saving} />
      <TripGear gear={data.gear} picked={picked} onChange={setGear} />
      <BagWeight bag={data.bag} />
      <PackingChecklist lines={data.packing} packed={packed} onToggle={toggle} />
    </section>
  );
}

/** The emergency card, documents, service and suit for a trip. */
export function TripReady({ ready: { data, water, setWater, docsWarn } }: { ready: ReturnType<typeof useTripReady> }) {
  const t = useT();
  const lang = useLang();
  if (!data) return null;
  return (
    <section className="card stack" aria-labelledby="ready-h">
      <h2 id="ready-h">{t("before.title")}</h2>

      {/* First and always open: the one part that may be needed in a hurry. */}
      <ReadySection id="emergency" title={t("before.emergency")} open>
        <EmergencyCard emergency={data.emergency} />
      </ReadySection>

      <ReadySection title={t("before.documents")} open={docsWarn}>
        <DocumentList documents={data.documents} />
        {data.missing.length > 0 && (
          <ul className="row-list">
            {data.missing.map((k) => (
              <li key={k}>
                <span>
                  <strong>{t(`before.doc.${k}`)}</strong>
                </span>
                <span className="badge warning">{t("before.notSaved")}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="muted">
          {t("before.documentsHelp")} <Link href="/logbook#documents">{t("nav.logbook")}</Link>
        </p>
      </ReadySection>

      {data.service.length > 0 && (
        <ReadySection title={t("before.service.title")} open>
          <ul className="row-list">
            {data.service.map(({ item, due, status }) => (
              <li key={item.id}>
                <span>
                  <strong>{item.name}</strong>
                  <span className="muted"> · {formatDate(due, false, lang)}</span>
                </span>
                <span className="badge warning">{t(`before.service.${status as Exclude<ServiceStatus, "ok">}`)}</span>
              </li>
            ))}
          </ul>
          <p className="muted">
            <Link href="/gear">{t("nav.gear")}</Link>
          </p>
        </ReadySection>
      )}

      <ReadySection title={t("before.suit")} open={data.waterC === null || data.suits.some((s) => s.verdict === "cold")}>
        <label className="row" style={{ gap: "0.5rem" }}>
          {t("before.water")}
          <input className="small-input" inputMode="decimal" value={water} onChange={(e) => setWater(e.target.value)} placeholder="°C" style={{ maxWidth: "6rem" }} />
        </label>
        {data.waterC !== null &&
          (data.suits.length ? (
            <ul className="row-list">
              {data.suits.map((s) => (
                <li key={s.item.id}>
                  <span>
                    <strong>{s.item.name}</strong>
                    <span className="muted">
                      {s.fineDownToC !== null && ` · ${t("before.fineDown", { temp: s.fineDownToC })}`}
                      {s.coldAtC !== null && ` · ${t("before.coldAt", { temp: s.coldAtC })}`}
                    </span>
                  </span>
                  <span className={`badge ${s.verdict === "cold" ? "warning" : ""}`}>{t(`before.suitVerdict.${s.verdict}`)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{t("before.noSuits")}</p>
          ))}
      </ReadySection>
    </section>
  );
}
