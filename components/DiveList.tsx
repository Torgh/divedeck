import Link from "next/link";
import { useState } from "react";
import { matchesDive } from "@/lib/diveSearch";
import { formatDate, formatNumber } from "@/lib/format";
import { gasesText } from "@/lib/gasText";
import type { Key } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/useLang";
import type { DiveRow, LogView } from "@/lib/views";
import { DIVE_TAGS } from "@/lib/record";
import { StatusBadge } from "./Findings";
import { Sparkline } from "./Sparkline";
import { useUnits } from "./Units";

const FILTERS: { id: string; label: Key; keep: (d: DiveRow, missing: Set<string>) => boolean }[] = [
  { id: "all", label: "diveList.all", keep: () => true },
  { id: "watch", label: "diveList.watch", keep: (d) => d.worstSeverity === "warning" || d.worstSeverity === "critical" },
  { id: "debrief", label: "diveList.noDebrief", keep: (d) => !d.hasReview },
  { id: "missing", label: "diveList.missing", keep: (d, missing) => missing.has(d.id) },
];

type SortKey = "seq" | "site" | "depth" | "time" | "score";
const SORTS: { id: SortKey; label: Key; value: (d: DiveRow) => number | string }[] = [
  { id: "seq", label: "diveList.sort.seq", value: (d) => d.seq },
  { id: "site", label: "diveList.sort.site", value: (d) => (d.site ?? "").toLowerCase() },
  { id: "depth", label: "diveList.sort.depth", value: (d) => d.maxDepthM },
  { id: "time", label: "diveList.sort.time", value: (d) => d.durationMin },
  { id: "score", label: "diveList.sort.score", value: (d) => d.score ?? -1 },
];
/** Names A–Z; numbers largest first (the newest, deepest, longest, best). */
const firstWay = (key: SortKey) => (key === "site" ? 1 : -1);

interface Look {
  query: string;
  filter: string;
  sort: { key: SortKey; dir: 1 | -1 };
}
const LOOK = "divedeck-list";
const ALL: Look = { query: "", filter: "all", sort: { key: "seq", dir: -1 } };

/** What was searched for stays while the app is open: back from a dive, the list is as it was left. */
function useLook(): [Look, (change: Partial<Look>) => void] {
  const [look, setLook] = useState<Look>(() => {
    try {
      const kept = JSON.parse(sessionStorage.getItem(LOOK) ?? "null") as Look | null;
      return kept && SORTS.some((s) => s.id === kept.sort?.key) ? { ...ALL, ...kept } : ALL;
    } catch {
      return ALL;
    }
  });
  const change = (part: Partial<Look>) => {
    const next = { ...look, ...part };
    setLook(next);
    try {
      sessionStorage.setItem(LOOK, JSON.stringify(next));
    } catch {
      // not kept: only for this page
    }
  };
  return [look, change];
}

/** The dives, newest first, with a search and filters. Shared by the web app and the phone app. */
export function DiveList({ log }: { log: Pick<LogView, "dives" | "todos"> }) {
  const { show } = useUnits();
  const t = useT();
  const lang = useLang();
  const [{ query, filter: wanted, sort }, change] = useLook();
  const sortBy = (key: SortKey) => change({ sort: sort.key === key ? { key, dir: sort.dir === 1 ? -1 : 1 } : { key, dir: firstWay(key) } });

  // Dives missing a detail other than the debrief (tank size, gas, site).
  const missing = new Set(log.todos.filter((t) => t.kind !== "review").flatMap((t) => t.dives));
  // A tag the diver uses is a filter too ("tag:boat").
  const usedTags = DIVE_TAGS.filter((tag) => log.dives.some((d) => d.tags.includes(tag)));
  const tagFilters = usedTags.map((tag) => ({ id: `tag:${tag}`, label: `tags.${tag}` as Key, keep: (d: DiveRow) => d.tags.includes(tag) }));
  // A tag no dive has any more filters nothing.
  const { id: filter, keep } = [...FILTERS, ...tagFilters].find((f) => f.id === wanted) ?? FILTERS[0];
  const value = SORTS.find((x) => x.id === sort.key)!.value;
  const dives = log.dives
    .filter((d) => keep(d, missing) && matchesDive(d, query, lang))
    .sort((a, b) => {
      const [x, y] = [value(a), value(b)];
      // Ties (the same site) stay newest first.
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir || b.seq - a.seq;
    });
  // A column head: sorts by it, a second click turns the order round.
  const head = (key: SortKey, className = "") => (
    <button type="button" className={className} aria-pressed={sort.key === key} onClick={() => sortBy(key)}>
      {t(SORTS.find((x) => x.id === key)!.label)}
      {sort.key === key ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
    </button>
  );

  return (
    <>
      <div className="toolbar">
        <label className="search">
          <span className="visually-hidden">{t("diveList.search")}</span>
          <input type="search" value={query} onChange={(e) => change({ query: e.target.value })} placeholder={t("diveList.searchPlaceholder")} />
        </label>
        <label className="sort-select">
          <span className="label">{t("diveList.sortBy")}</span>
          <select
            value={`${sort.key}:${sort.dir}`}
            onChange={(e) => {
              const [key, dir] = e.target.value.split(":");
              change({ sort: { key: key as SortKey, dir: Number(dir) as 1 | -1 } });
            }}
          >
            {SORTS.flatMap((x) =>
              (x.id === "site" ? [1, -1] : [-1, 1]).map((dir) => (
                <option key={`${x.id}:${dir}`} value={`${x.id}:${dir}`}>
                  {t(x.label)} {dir === 1 ? "↑" : "↓"}
                </option>
              )),
            )}
          </select>
        </label>
        <div className="chips" role="group" aria-label={t("diveList.show")}>
          {[...FILTERS, ...tagFilters].map((f) => {
            const count = log.dives.filter((d) => f.keep(d, missing)).length;
            return (
              <button key={f.id} type="button" className="chip" aria-pressed={filter === f.id} onClick={() => change({ filter: f.id })}>
                {t(f.label)} <span className="count">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {dives.length < log.dives.length && (
        <div className="row" role="status">
          <span className="muted">{t("diveList.shown", { shown: dives.length, n: log.dives.length })}</span>
          <button type="button" className="button small" onClick={() => change({ query: "", filter: "all" })}>
            {t("diveList.showAll")}
          </button>
        </div>
      )}
      {dives.length ? (
        <ul className="dive-list">
          {/* The table's head on a wide screen; a phone sorts with the menu above. */}
          <li className="dive-list-head" aria-label={t("diveList.sortBy")}>
            <button type="button" aria-pressed={sort.key === "seq"} aria-label={t("diveList.sort.seq")} onClick={() => sortBy("seq")}>
              #{sort.key === "seq" ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
            </button>
            <span />
            {head("site")}
            <span>{t("diveList.col.date")}</span>
            {head("depth", "num")}
            {head("time", "num")}
            <span>{t("diveList.col.gas")}</span>
            <span />
            {head("score", "num")}
          </li>
          {dives.map((d) => (
            <li key={d.id}>
              <Link href={`/dives/${d.id}`} className="card dive-row">
                <span className="seq">#{d.seq}</span>
                <Sparkline depths={d.sparkline} />
                <span className="main">
                  <strong>{d.site || <span className="muted">{t("diveList.noSite")}</span>}</strong>
                  <span className="secondary meta">
                    <span className="c-date">{formatDate(d.start, true, lang)}</span>
                    <span className="c-depth">{show("depth", d.maxDepthM)}</span>
                    <span className="c-time">{formatNumber(d.durationMin, 0, "min", lang)}</span>
                    <span className="c-gas" title={gasesText(d.gases, t) || undefined}>
                      {gasesText(d.gases, t) || t("diveList.gasUnknown")}
                    </span>
                  </span>
                </span>
                <span className="side">
                  <StatusBadge severity={d.worstSeverity} />
                  {d.leftOut && <span className="badge">{t("log.leftOut")}</span>}
                  {!d.hasReview && <span className="badge">{t("diveList.noDebrief")}</span>}
                </span>
                <span className="score" aria-label={d.score === null ? t("diveList.noScore") : t("diveList.score", { score: d.score })}>
                  {d.score ?? "–"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">{t("diveList.noMatch")}</p>
      )}
    </>
  );
}
