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
import { DocumentList, documentWarns, EmergencyCard, PackingChecklist, packedCount, ReadySection } from "./TripChecklists";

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

/** What a trip still needs, and the packing list's ticks: asked for once, for every tab of the trip that shows it. */
export function useTripReady(tripId: string) {
  const [water, setWater] = useState("");
  const query = water.trim() && Number.isFinite(Number(water.replace(",", "."))) ? `?water=${Number(water.replace(",", "."))}` : "";
  const { data } = useLive<Ready>(`/api/trips/${tripId}/ready${query}`);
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

  return { data, water, setWater, packed, count, docsWarn, toggle, saving: saving.state };
}

/** The packing list, ticked as the bag fills. */
export function TripPacking({ ready: { data, packed, count, toggle, saving } }: { ready: ReturnType<typeof useTripReady> }) {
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
