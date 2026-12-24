"use client";

import Link from "next/link";
import { useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import { Measure } from "@/components/Measure";
import { useUnits } from "@/components/Units";
import { useLive } from "@/components/useLive";
import { formatMinutes, formatNumber } from "@/lib/format";
import type { Key } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/useLang";
import type { YearSummary } from "@/lib/yearSummary";

/** "23,4 → 16,2 L/min": the unit once, after the last figure. */
function thenNow(first: string, last: string, unit: string) {
  return `${first.endsWith(` ${unit}`) ? first.slice(0, -unit.length - 1) : first} → ${last}`;
}

/** Then → now, with the arrow pointing the way it went. */
function Change({ label, change, show, unit = "", betterLower }: { label: string; change: { first: number; last: number } | null; show: (n: number) => string; unit?: string; betterLower?: boolean }) {
  const t = useT();
  if (!change) return null;
  const diff = change.last - change.first;
  const better = diff === 0 ? null : betterLower ? diff < 0 : diff > 0;
  return (
    <div className="tile card">
      <div className="label">{label}</div>
      <div className="value">
        <Measure text={thenNow(show(change.first), show(change.last), unit)} />
      </div>
      <div className="note">{better === null ? t("year.same") : better ? t("year.better") : t("year.worse")}</div>
    </div>
  );
}

/** A year of diving: how much, how deep, what was new, and how the diver changed. */
export default function YearPage() {
  const t = useT();
  const lang = useLang();
  const { show, unit } = useUnits();
  const [year, setYear] = useState<number | null>(null);
  const { data } = useLive<{ version: string; years: number[]; summary: YearSummary }>(`/api/year${year ? `?year=${year}` : ""}`);
  if (!data) return null;
  const s = data.summary;
  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div>
        <h1>{t("year.title", { year: s.year })}</h1>
        {data.years.length > 1 && (
          <div className="chips no-print" role="group" aria-label={t("year.pick")}>
            {data.years.map((y) => (
              <button key={y} type="button" className="chip" aria-pressed={y === s.year} onClick={() => setYear(y)}>
                {y}
              </button>
            ))}
          </div>
        )}
      </div>
      {!s.dives ? (
        <EmptyState title={t("year.none")}>{t("year.noneHelp")}</EmptyState>
      ) : (
        <>
          <div className="tiles">
            <div className="tile card">
              <div className="label">{t("year.dives")}</div>
              <div className="value">{s.dives}</div>
              <div className="note">{t("year.days", { n: s.days })}</div>
            </div>
            <div className="tile card">
              <div className="label">{t("year.underwater")}</div>
              <div className="value">
                <Measure text={formatMinutes(s.minutes, lang)} />
              </div>
            </div>
            {s.deepest && (
              <div className="tile card">
                <div className="label">{t("year.deepest")}</div>
                <div className="value">{show("depth", s.deepest.maxDepthM)}</div>
                <div className="note">
                  <Link href={`/dives/${s.deepest.id}`}>#{s.deepest.seq}</Link>
                </div>
              </div>
            )}
            {s.longest && (
              <div className="tile card">
                <div className="label">{t("year.longest")}</div>
                <div className="value">{s.longest.durationMin} min</div>
                <div className="note">
                  <Link href={`/dives/${s.longest.id}`}>#{s.longest.seq}</Link>
                </div>
              </div>
            )}
            {s.best && (
              <div className="tile card">
                <div className="label">{t("year.best")}</div>
                <div className="value">{s.best.score}</div>
                <div className="note">
                  <Link href={`/dives/${s.best.id}`}>#{s.best.seq}</Link>
                </div>
              </div>
            )}
          </div>

          <section className="card stack">
            <h2>{t("year.where")}</h2>
            <p style={{ margin: 0 }}>
              {t("year.sites", { n: s.sites })}
              {s.newSites.length > 0 && ` · ${t("year.newSites", { names: s.newSites.join(", ") })}`}
            </p>
            {s.places.length > 0 && <p className="muted" style={{ margin: 0 }}>{s.places.join(" · ")}</p>}
            {Object.keys(s.tags).length > 0 && (
              <div className="chip-list">
                {Object.entries(s.tags).map(([tag, n]) => (
                  <span key={tag}>
                    {t(`tags.${tag}` as Key)} ×{n}
                  </span>
                ))}
              </div>
            )}
            {s.species > 0 && (
              <p style={{ margin: 0 }}>
                {t("year.species", { n: s.species })}
                {s.newSpecies.length > 0 && ` · ${t("year.newSpecies", { names: s.newSpecies.join(", ") })}`}
              </p>
            )}
          </section>

          {(s.rmv || s.lead || s.score) && (
            <section className="stack">
              <h2>{t("year.change")}</h2>
              <div className="tiles roomy">
                <Change label={t("year.rmv")} change={s.rmv} show={(n) => show("flow", n)} unit={unit("flow")} betterLower />
                <Change label={t("year.lead")} change={s.lead} show={(n) => show("weight", n)} unit={unit("weight")} betterLower />
                <Change label={t("year.score")} change={s.score} show={(n) => formatNumber(n, 1, "", lang)} />
              </div>
              <p className="muted">{t("year.changeHelp")}</p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
