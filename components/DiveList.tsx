import Link from "next/link";
import { useState } from "react";
import { formatDate, formatNumber } from "@/lib/format";
import type { Key, Lang } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/useLang";
import type { DiveRow, LogView } from "@/lib/views";
import { DIVE_TAGS } from "@/lib/record";
import { StatusBadge } from "./Findings";
import { Icon } from "./Icons";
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
  { id: "score", label: "diveList.sort.score", value: (d) => d.score },
];
/** Names A–Z; numbers largest first (the newest, deepest, longest, best). */
const firstWay = (key: SortKey) => (key === "site" ? 1 : -1);

/** Matches the words typed against the dive's number, date, site and gas. */
function matches(d: DiveRow, query: string, lang: Lang) {
  const text = `#${d.seq} ${formatDate(d.start, true, lang)} ${d.site ?? ""} ${d.gases.join(" ")}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => text.includes(word));
}

/** The dives, newest first, with a search and filters. Shared by the web app and the phone app. */
export function DiveList({ log }: { log: Pick<LogView, "dives" | "todos"> }) {
  const { show } = useUnits();
  const t = useT();
  const lang = useLang();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "seq", dir: -1 });
  const sortBy = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: firstWay(key) }));

  // Dives missing a detail other than the debrief (tank size, gas, site).
  const missing = new Set(log.todos.filter((t) => t.kind !== "review").flatMap((t) => t.dives));
  // A tag the diver uses is a filter too ("tag:boat").
  const usedTags = DIVE_TAGS.filter((tag) => log.dives.some((d) => d.tags.includes(tag)));
  const tagFilters = usedTags.map((tag) => ({ id: `tag:${tag}`, label: `tags.${tag}` as Key, keep: (d: DiveRow) => d.tags.includes(tag) }));
  const keep = [...FILTERS, ...tagFilters].find((f) => f.id === filter)?.keep ?? (() => true);
  const value = SORTS.find((x) => x.id === sort.key)!.value;
  const dives = log.dives
    .filter((d) => keep(d, missing) && matches(d, query, lang))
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
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("diveList.searchPlaceholder")} />
        </label>
        <label className="sort-select">
          <span className="label">{t("diveList.sortBy")}</span>
          <select
            value={`${sort.key}:${sort.dir}`}
            onChange={(e) => {
              const [key, dir] = e.target.value.split(":");
              setSort({ key: key as SortKey, dir: Number(dir) as 1 | -1 });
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
              <button key={f.id} type="button" className="chip" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
                {t(f.label)} <span className="count">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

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
                    <span className="c-gas" title={d.gases.join(", ") || undefined}>
                      {d.gases.join(", ") || t("diveList.gasUnknown")}
                    </span>
                  </span>
                </span>
                <span className="side">
                  <StatusBadge severity={d.worstSeverity} />
                  {d.leftOut && <span className="badge">{t("log.leftOut")}</span>}
                  {d.hasReview && (
                    <span className="badge good" title={t("diveList.debriefed")}>
                      {Icon.check}
                      {t("diveList.debrief")}
                    </span>
                  )}
                </span>
                <span className="score" aria-label={t("diveList.score", { score: d.score })}>
                  {d.score}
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
