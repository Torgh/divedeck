"use client";

import Link from "next/link";
import { useState } from "react";
import type { DocumentKind, DocumentStatus, PackingLine, SuitAdvice, TravelDocument, TripEmergency } from "@/lib/beforeTrip";
import { formatDate } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/useLang";
import type { ServiceStatus } from "@/lib/gearService";
import type { GearItem } from "@/lib/kit";
import { api, useLive } from "./useLive";
import { SaveError, SaveStatus, useSaveState } from "./SaveStatus";
import { DocumentList, EmergencyCard, PackingChecklist } from "./TripChecklists";

interface Ready {
  version: string;
  end: string | null;
  documents: { doc: TravelDocument; status: DocumentStatus }[];
  missing: DocumentKind[];
  packing: PackingLine[];
  waterC: number | null;
  suits: SuitAdvice[];
  emergency: TripEmergency | null;
  packed: string[];
  service: { item: GearItem; due: string; status: ServiceStatus }[];
}

/** Documents, suit, packing list and the emergency card for a trip. */
export function TripReady({ tripId }: { tripId: string }) {
  const t = useT();
  const lang = useLang();
  const [water, setWater] = useState("");
  const query = water.trim() && Number.isFinite(Number(water.replace(",", "."))) ? `?water=${Number(water.replace(",", "."))}` : "";
  const { data } = useLive<Ready>(`/api/trips/${tripId}/ready${query}`);
  // Ticked here at once; saved on the trip, so the phone and the next visit have them too.
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const saving = useSaveState();
  if (!data) return null;
  const packed = new Set([...data.packed.filter((k) => ticks[k] !== false), ...Object.keys(ticks).filter((k) => ticks[k])]);
  const toggle = (key: string) => {
    const done = !packed.has(key);
    setTicks((old) => ({ ...old, [key]: done }));
    void saving.run(() => api(`/api/trips/${tripId}/packed`, "PUT", { key, done })).then((ok) => ok || setTicks((old) => ({ ...old, [key]: !done })));
  };

  return (
    <section className="card stack" aria-labelledby="ready-h" id="ready">
      <h2 id="ready-h">{t("before.title")}</h2>

      <h3>{t("before.documents")}</h3>
      <DocumentList documents={data.documents} />
      {data.missing.length > 0 && (
        <ul className="bin-list">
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

      {data.service.length > 0 && (
        <>
          <h3>{t("before.service.title")}</h3>
          <ul className="bin-list">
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
        </>
      )}

      <h3>{t("before.suit")}</h3>
      <label className="row" style={{ gap: "0.5rem" }}>
        {t("before.water")}
        <input className="small-input" inputMode="decimal" value={water} onChange={(e) => setWater(e.target.value)} placeholder="°C" style={{ maxWidth: "6rem" }} />
      </label>
      {data.waterC !== null &&
        (data.suits.length ? (
          <ul className="bin-list">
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

      <div className="card-head">
        <h3>{t("before.packing")}</h3>
        <SaveStatus state={saving.state} />
      </div>
      <SaveError state={saving.state} />
      <PackingChecklist lines={data.packing} packed={packed} onToggle={toggle} />

      <h3>{t("before.emergency")}</h3>
      <EmergencyCard emergency={data.emergency} />
    </section>
  );
}
