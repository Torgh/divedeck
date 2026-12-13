import { useState } from "react";
import { DetailsForm } from "@/components/DetailsForm";
import { headline, MetricCards, ScoreRing } from "@/components/DiveSummary";
import { DiveList } from "@/components/DiveList";
import { FindingBadge, Findings } from "@/components/Findings";
import { FoldedMarkdown } from "@/components/FoldedMarkdown";
import { EmptyState } from "@/components/EmptyState";
import { ProfileCharts } from "@/components/ProfileCharts";
import { useUnits } from "@/components/Units";
import { autoDebrief } from "@/lib/autoDebrief";
import { formatDate } from "@/lib/format";
import { rich } from "@/lib/i18n/rich";
import { useLang, useT } from "@/lib/i18n/useLang";
import type { Kit } from "@/lib/kit";
import type { DetailsChange } from "@/lib/phoneEdits";
import { type DiveRecord } from "@/lib/record";
import { diveView, type LogView } from "@/lib/views";

export function LogScreen({ log }: { log: LogView }) {
  const t = useT();
  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div className="page-head">
        <h1>{t("nav.log")}</h1>
      </div>
      {log.dives.length ? (
        <DiveList log={log} />
      ) : (
        <EmptyState title={t("phone.noDivesTitle")} action={<a className="button primary" href="#/file">{t("phone.importUddf")}</a>}>
          {t("phone.noDives")}
        </EmptyState>
      )}
    </div>
  );
}

/** One dive, as on the PC: its details are changed here and sent to the PC; without a debrief, one from the numbers. */
export function DiveScreen({
  records,
  id,
  onPhone,
  kit,
  onSaveDetails,
  startEditing = false,
}: {
  records: DiveRecord[];
  id: string;
  onPhone: boolean;
  kit: Kit;
  onSaveDetails: (change: DetailsChange) => Promise<void>;
  /** Opened at "#details": the details form, ready to fill in. */
  startEditing?: boolean;
}) {
  const { show } = useUnits();
  const t = useT();
  const lang = useLang();
  const [tab, setTab] = useState<"debrief" | "findings">("debrief");
  const [editing, setEditing] = useState(startEditing);
  const data = diveView(records, id, lang);
  if (!data) return <div className="notice">{rich(t("phone.noDive"), { a: (s) => <a href="#/dives">{s}</a> })}</div>;
  const { dive, metrics, details } = data;
  const site = [dive.site, dive.location].filter(Boolean).join(", ");
  const facts: [string, string | undefined][] = [
    [t("phone.site"), site || undefined],
    [t("details.buddy"), details.buddy],
    [t("gear.kind.tank"), data.tanks[0]?.volumeL ? show("volume", data.tanks[0].volumeL) : undefined],
    [t("phone.lead"), details.ballastKg !== undefined ? `${details.ballastKg} kg` : undefined],
    [t("phone.weighting"), details.weighting && t(`feel.${details.weighting}`)],
    [t("details.notes"), details.notes],
  ];
  const known = facts.filter((f): f is [string, string] => !!f[1]);

  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div className="dive-head">
        <div>
          <a className="back" href="#/dives">
            ‹ {t("nav.log")}
          </a>
          <h1>{t("dive.title", { seq: data.seq })}</h1>
          <div className="secondary">{[formatDate(dive.start, true, lang), metrics.gases.join(", ") || t("diveList.gasUnknown"), site || null].filter(Boolean).join(" · ")}</div>
        </div>
        <nav className="row" aria-label={t("dive.other")}>
          {data.prevId && (
            <a className="button" href={`#/dives/${data.prevId}`} aria-label={t("dive.previous", { seq: data.seq - 1 })}>
              ‹ #{data.seq - 1}
            </a>
          )}
          {data.nextId && (
            <a className="button" href={`#/dives/${data.nextId}`} aria-label={t("dive.next", { seq: data.seq + 1 })}>
              #{data.seq + 1} ›
            </a>
          )}
        </nav>
      </div>

      {onPhone && (
        <div className="notice">
          {rich(t("phone.importedHere"), { a: (s) => <a href="#/file">{s}</a> })}
        </div>
      )}

      <section className="card verdict" aria-label={t("dive.score")}>
        <ScoreRing score={metrics.score} />
        <div style={{ flex: "1 1 320px" }}>
          <p className="headline">{headline(data.findings, t)}</p>
          <div className="row" style={{ gap: "0.5rem" }}>
            {data.findings.map((f, i) => (
              <FindingBadge key={`${f.title}${i}`} finding={f} />
            ))}
          </div>
        </div>
      </section>

      <section className="card" aria-labelledby="profile-h">
        <h2 id="profile-h">{t("summary.profile")}</h2>
        <ProfileCharts view={data} />
      </section>

      <MetricCards data={data} />

      <section className="card" aria-label={t("dive.debriefAndFindings")}>
        <div className="tabs" role="tablist">
          {(
            [
              { id: "debrief", label: t("diveList.debrief") },
              { id: "findings", label: t("dive.findings", { n: data.findings.length }) },
            ] as const
          ).map((x) => (
            <button key={x.id} type="button" role="tab" aria-selected={tab === x.id} onClick={() => setTab(x.id)}>
              {x.label}
            </button>
          ))}
        </div>
        <div role="tabpanel">
          {tab === "findings" ? (
            <Findings findings={data.findings} />
          ) : data.review ? (
            <div className="review">
              <FoldedMarkdown key={data.review.savedAt} markdown={data.review.markdown} />
              <p className="muted">{t("common.savedOn", { date: formatDate(data.review.savedAt.slice(0, 19), true, lang) })}</p>
            </div>
          ) : (
            <div className="review">
              <p className="muted" style={{ marginTop: 0 }}>
                <strong>{t("phone.autoDebrief")}</strong>
              </p>
              <FoldedMarkdown markdown={autoDebrief(metrics, data.averages, lang)} />
              <p className="muted">{onPhone ? t("phone.noDebriefHere") : t("phone.noDebrief")}</p>
            </div>
          )}
        </div>
      </section>

      <section className="card metric-card" id="details" aria-labelledby="details-h">
        <h3 id="details-h">{t("dive.details")}</h3>
        {editing ? (
          <DetailsForm
            key={id}
            id={id}
            details={details}
            site={dive.site}
            kit={kit}
            save={onSaveDetails}
            savedText={t("phone.detailsHere")}
            onSaved={() => setEditing(false)}
          />
        ) : (
          <>
            {known.map(([label, value]) => (
              <div key={label} className="kv">
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
            <div className="row">
              <button type="button" className="button" onClick={() => setEditing(true)}>
                {t("phone.editDetails")}
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
