"use client";

import Link from "next/link";
import { useState } from "react";
import type { DocumentKind, DocumentStatus, PackingLine, SuitAdvice, TravelDocument, TripEmergency } from "@/lib/beforeTrip";
import { formatDate } from "@/lib/format";
import type { Key } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/useLang";
import type { ServiceStatus } from "@/lib/gearService";
import type { GearItem } from "@/lib/kit";
import { useLive } from "./useLive";

interface Ready {
  version: string;
  end: string | null;
  documents: { doc: TravelDocument; status: DocumentStatus }[];
  missing: DocumentKind[];
  packing: PackingLine[];
  waterC: number | null;
  suits: SuitAdvice[];
  emergency: TripEmergency | null;
  service: { item: GearItem; due: string; status: ServiceStatus }[];
}

/** Documents, suit, packing list and the emergency card for a trip. */
export function TripReady({ tripId }: { tripId: string }) {
  const t = useT();
  const lang = useLang();
  const [water, setWater] = useState("");
  const query = water.trim() && Number.isFinite(Number(water.replace(",", "."))) ? `?water=${Number(water.replace(",", "."))}` : "";
  const { data } = useLive<Ready>(`/api/trips/${tripId}/ready${query}`);
  const [packed, setPacked] = useState<Set<string>>(new Set());
  if (!data) return null;
  const docLine = (d: TravelDocument) => [d.name || t(`before.doc.${d.kind}`), d.number && `#${d.number}`].filter(Boolean).join(" ");
  const e = data.emergency;

  return (
    <section className="card stack" aria-labelledby="ready-h" id="ready">
      <h2 id="ready-h">{t("before.title")}</h2>

      <h3>{t("before.documents")}</h3>
      {data.documents.length || data.missing.length ? (
        <ul className="bin-list">
          {data.documents.map(({ doc, status }) => (
            <li key={doc.id}>
              <span>
                <strong>{docLine(doc)}</strong>
                {doc.expires && <span className="muted"> · {t("before.expires", { date: formatDate(doc.expires, false, lang) })}</span>}
                {doc.phone && <span className="muted"> · {doc.phone}</span>}
              </span>
              <span className={`badge ${status === "ok" || status === "noDate" ? "" : "warning"}`}>{t(`before.status.${status}`)}</span>
            </li>
          ))}
          {data.missing.map((k) => (
            <li key={k}>
              <span>
                <strong>{t(`before.doc.${k}`)}</strong>
              </span>
              <span className="badge warning">{t("before.notSaved")}</span>
            </li>
          ))}
        </ul>
      ) : null}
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

      <h3>{t("before.packing")}</h3>
      <ul className="pack-list">
        {data.packing.map((p) => {
          const key = `${p.reason}:${p.name}`;
          return (
            <li key={key}>
              <label className="check-row">
                <input type="checkbox" checked={packed.has(key)} onChange={() => setPacked((old) => new Set(old.has(key) ? [...old].filter((k) => k !== key) : [...old, key]))} />
                <span>
                  {p.isKey ? t(`before.pack.${p.name}` as Key) : p.name}
                  {p.reason !== "set" && p.reason !== "always" && <span className="muted"> · {t(`before.why.${p.reason}`)}</span>}
                </span>
              </label>
            </li>
          );
        })}
      </ul>

      <h3>{t("before.emergency")}</h3>
      {e ? (
        <dl className="emergency-card">
          {e.chamber && (
            <>
              <dt>{t("before.chamber")}</dt>
              <dd>
                {e.chamber}
                {e.chamberPhone && <> · <a href={`tel:${e.chamberPhone.replace(/\s/g, "")}`}>{e.chamberPhone}</a></>}
              </dd>
            </>
          )}
          {e.danPhone && (
            <>
              <dt>{t("before.dan")}</dt>
              <dd>
                <a href={`tel:${e.danPhone.replace(/\s/g, "")}`}>{e.danPhone}</a>
              </dd>
            </>
          )}
          {e.localEmergency && (
            <>
              <dt>{t("before.local")}</dt>
              <dd>
                <a href={`tel:${e.localEmergency.replace(/\s/g, "")}`}>{e.localEmergency}</a>
              </dd>
            </>
          )}
          {e.hospital && (
            <>
              <dt>{t("before.hospital")}</dt>
              <dd>{e.hospital}</dd>
            </>
          )}
          {e.notes && (
            <>
              <dt>{t("before.notes")}</dt>
              <dd>{e.notes}</dd>
            </>
          )}
          {e.source && (
            <>
              <dt>{t("before.source")}</dt>
              <dd className="muted">
                {e.source} · {formatDate(e.savedAt.slice(0, 10), false, lang)}
              </dd>
            </>
          )}
        </dl>
      ) : (
        <p className="muted">{t("before.noEmergency")}</p>
      )}
    </section>
  );
}
