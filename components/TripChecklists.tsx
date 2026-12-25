import { type DocumentStatus, type PackingLine, packingKey, type TravelDocument, type TripEmergency } from "@/lib/beforeTrip";
import { formatDate, localTime } from "@/lib/format";
import type { Key } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/useLang";
import type { ReactNode } from "react";

/** How many lines of the packing list are ticked: "7/12". */
export function packedCount(lines: PackingLine[], packed: Set<string>): { done: number; total: number } {
  return { done: lines.filter((l) => packed.has(packingKey(l))).length, total: lines.length };
}

/** Whether a document needs a look before the trip (expired, or runs out before it ends). */
export const documentWarns = (status: DocumentStatus) => status !== "ok" && status !== "noDate";

/** A part of the "ready to go" card that folds away; `open` is how it starts (a warning keeps it open). */
export function ReadySection({ id, title, aside, open, children }: { id?: string; title: string; aside?: ReactNode; open: boolean; children: ReactNode }) {
  return (
    <details className="ready-section" id={id} open={open}>
      <summary>
        <h3>{title}</h3>
        {aside}
      </summary>
      <div className="stack">{children}</div>
    </details>
  );
}

/** The packing list with its ticks; shared by the web app and the phone (offline). */
export function PackingChecklist({ lines, packed, onToggle }: { lines: PackingLine[]; packed: Set<string>; onToggle: (key: string) => void }) {
  const t = useT();
  return (
    <ul className="pack-list">
      {lines.map((p) => {
        const key = packingKey(p);
        return (
          <li key={key}>
            <label className="check-row">
              <input type="checkbox" checked={packed.has(key)} onChange={() => onToggle(key)} />
              <span>
                {p.isKey ? t(`before.pack.${p.name}` as Key) : p.name}
                {p.reason !== "set" && p.reason !== "always" && <span className="muted"> · {t(`before.why.${p.reason}`)}</span>}
              </span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

/** The trip's emergency card: chamber, DAN's line, the local number; phone numbers are tel: links. */
export function EmergencyCard({ emergency: e }: { emergency: TripEmergency | null }) {
  const t = useT();
  const lang = useLang();
  return (
    <>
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
                {e.source} · {formatDate(localTime(e.savedAt), false, lang)}
              </dd>
            </>
          )}
        </dl>
      ) : (
        <p className="muted">{t("before.noEmergency")}</p>
      )}
    </>
  );
}

/** The documents for the trip with their numbers and phones, so the policy number is at hand offline. */
export function DocumentList({ documents }: { documents: { doc: TravelDocument; status: DocumentStatus }[] }) {
  const t = useT();
  const lang = useLang();
  return (
    <ul className="row-list">
      {documents.map(({ doc, status }) => (
        <li key={doc.id}>
          <span>
            <strong>{[doc.name || t(`before.doc.${doc.kind}`), doc.number && `#${doc.number}`].filter(Boolean).join(" ")}</strong>
            {doc.expires && <span className="muted"> · {t("before.expires", { date: formatDate(doc.expires, false, lang) })}</span>}
            {doc.phone && (
              <>
                {" · "}
                <a href={`tel:${doc.phone.replace(/\s/g, "")}`}>{doc.phone}</a>
              </>
            )}
          </span>
          <span className={`badge ${documentWarns(status) ? "warning" : ""}`}>{t(`before.status.${status}`)}</span>
        </li>
      ))}
    </ul>
  );
}
