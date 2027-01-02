"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { formatNumber } from "@/lib/format";
import { gasText } from "@/lib/gasText";
import type { Lang, T } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/useLang";
import type { DiveView } from "@/lib/views";
import { type ChartProps, LineChart } from "./LineChart";
import { onTabKey, useOpenTabInView } from "./Tabs";
import { useUnits } from "./Units";

/** Water this even (°C from the coldest to the warmest) is one figure, not a chart. */
const EVEN_TEMP_C = 1;

/** A phone's width, where the charts become tabs (the same breakpoint as the tab bar). */
const NARROW = "(max-width: 760px)";
const subscribeNarrow = (onChange: () => void) => {
  const query = window.matchMedia(NARROW);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const useNarrow = () => useSyncExternalStore(subscribeNarrow, () => window.matchMedia(NARROW).matches, () => false);

type ChartKey = "depth" | "tank" | "ppo2" | "temp";

const minutes = (v: number) => `${Math.floor(v)}:${String(Math.round((v % 1) * 60)).padStart(2, "0")}`;

/**
 * The depth profile and, under it, one small chart per other measurement (tank pressure, ppO2,
 * temperature). Each has its own axis; they share the time axis and one crosshair. On a phone they
 * are tabs, one chart at a time, so the page doesn't become a long scroll of charts.
 */
export function ProfileCharts({ view }: { view: DiveView }) {
  const [hover, setHover] = useState<number | null>(null);
  const [tab, setTab] = useState<ChartKey>("depth");
  // A stretch of the dive chosen by dragging across a chart (indexes into the profile).
  const [range, setRange] = useState<[number, number] | null>(null);
  const narrow = useNarrow();
  const chartTabs = useOpenTabInView(tab);
  const units = useUnits();
  const t = useT();
  const lang = useLang();
  // Made once per dive, language and units: the pointer moving over a chart draws only the crosshair anew.
  const { charts, evenTemp } = useMemo(() => profileCharts(view, { t, lang, units, narrow }), [view, t, lang, units, narrow]);

  if (!charts.length) return <p className="muted">{t("charts.noProfile")}</p>;
  const showing = (key: ChartKey) => !narrow || (charts.some((c) => c.key === tab) ? tab : "depth") === key;
  const shared = { xUnit: t("charts.time"), formatX: minutes, hover, onHover: setHover, labelMargin: !narrow, selection: range, onSelect: setRange };
  return (
    <div className="stack">
      {narrow && charts.length > 1 && (
        <div className="tabs chart-tabs" role="tablist" ref={chartTabs} aria-label={t("charts.charts")} onKeyDown={onTabKey}>
          {charts.map(({ key }) => (
            <button key={key} type="button" role="tab" id={`chart-tab-${key}`} aria-selected={showing(key)} tabIndex={showing(key) ? 0 : -1} aria-controls={showing(key) ? `chart-${key}` : undefined} onClick={() => setTab(key)}>
              {t(`charts.tab.${key}`)}
            </button>
          ))}
        </div>
      )}
      {/* Always there, so a screen reader hears it change. */}
      <div role="status">
        {range ? (
          <RangeStats view={view} range={range} onClear={() => setRange(null)} />
        ) : (
          <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
            {t("range.hint")} {!narrow && t("range.hintKeys")}
          </p>
        )}
      </div>
      {charts
        .filter((c) => showing(c.key))
        .map((c) => (
          <div key={c.key} id={`chart-${c.key}`} {...(narrow && charts.length > 1 ? { role: "tabpanel", "aria-labelledby": `chart-tab-${c.key}` } : {})}>
            <h3>{c.heading}</h3>
            {c.note && (
              <p className="muted" style={{ margin: 0, fontSize: "0.8rem" }}>
                {c.note}
              </p>
            )}
            <LineChart {...shared} {...c.props} />
          </div>
        ))}
      {evenTemp !== null && (
        <p style={{ margin: 0 }}>
          {t("charts.waterTemp")}: <strong>{units.show("temperature", evenTemp)}</strong> <span className="muted">· {t("charts.evenTemp")}</span>
        </p>
      )}
    </div>
  );
}

interface ProfileChart {
  key: ChartKey;
  heading: string;
  note?: string;
  props: Pick<ChartProps, "title" | "x" | "series" | "formatY" | "height" | "invertY" | "includeY" | "refLines" | "bands" | "markers" | "extraRows">;
}

/** The charts a dive has data for, and the water's temperature when it is too even for a chart. */
function profileCharts(view: DiveView, { t, lang, units, narrow }: { t: T; lang: Lang; units: ReturnType<typeof useUnits>; narrow: boolean }): { charts: ProfileChart[]; evenTemp: number | null } {
  const { profile } = view;
  if (!profile.length) return { charts: [], evenTemp: null };
  const { show, value, unit } = units;
  const num = (v: number, digits: number) => formatNumber(v, digits, "", lang);
  // Values in the diver's units; a missing one stays missing.
  const to = (quantity: Parameters<typeof value>[0], v: number | null) => (v === null ? null : value(quantity, v));
  const has = (key: "tankBar" | "ppo2" | "tempC" | "ceilingM") => profile.some((p) => p[key] !== null);
  const x = profile.map((p) => p.tMin);
  const temps = profile.flatMap((p) => (p.tempC === null ? [] : [p.tempC]));
  const [coldest, warmest] = [Math.min(...temps), Math.max(...temps)];
  const even = temps.length > 0 && warmest - coldest < EVEN_TEMP_C;

  const charts: ProfileChart[] = [
    {
      key: "depth",
      heading: t("charts.depth"),
      props: {
        x,
        title: t("charts.depthProfile"),
        invertY: true,
        includeY: [0],
        height: 260,
        formatY: (v) => `${num(v, 1)} ${unit("depth")}`,
        series: [
          { key: "depth", label: t("charts.depth"), color: "var(--series-1)", area: true, values: profile.map((p) => value("depth", p.depthM)) },
          ...(has("ceilingM") ? [{ key: "ceiling", label: t("charts.decoStop"), color: "var(--series-2)", values: profile.map((p) => to("depth", p.ceilingM)) }] : []),
        ],
        bands: [
          ...view.fastAscents.map((a) => ({ from: a.fromMin, to: a.toMin, label: t("charts.fastAscent"), color: "var(--serious)" })),
          ...view.safetyStops.map((a) => ({ from: a.fromMin, to: a.toMin, label: t(a.deco ? "charts.decoStop" : narrow ? "charts.safetyStopShort" : "charts.safetyStop"), color: "var(--good)" })),
        ].sort((a, b) => a.from - b.from),
        markers: view.gasSwitches.map((g) => ({ x: g.tMin, label: `→ ${gasText(g.gas, t)}` })),
        extraRows: (i) => [{ label: t("charts.ascentRate"), value: show("speed", Math.max(0, profile[i].ascentMMin)) }],
      },
    },
  ];
  if (has("tankBar"))
    charts.push({
      key: "tank",
      heading: t("charts.tankPressure"),
      props: {
        x,
        title: t("charts.tankPressure"),
        height: 140,
        includeY: [0],
        formatY: (v) => `${num(v, 0)} ${unit("pressure")}`,
        series: [{ key: "tank", label: t("charts.tankPressure"), color: "var(--series-1)", values: profile.map((p) => to("pressure", p.tankBar)) }],
      },
    });
  if (has("ppo2"))
    charts.push({
      key: "ppo2",
      heading: "ppO2",
      note: t("charts.ppo2Lines"),
      props: {
        x,
        title: "ppO2",
        height: 140,
        includeY: [0],
        formatY: (v) => `${num(v, 2)} bar`,
        refLines: [
          { y: 1.4, label: t("charts.work") },
          { y: 1.6, label: t("charts.deco") },
        ],
        series: [{ key: "ppo2", label: "ppO2", color: "var(--series-1)", values: profile.map((p) => p.ppo2) }],
      },
    });
  if (has("tempC") && !even)
    charts.push({
      key: "temp",
      heading: t("charts.waterTemp"),
      props: {
        x,
        title: t("charts.waterTemp"),
        height: 120,
        formatY: (v) => `${num(v, 1)} ${unit("temperature")}`,
        series: [{ key: "temp", label: t("charts.temperature"), color: "var(--series-1)", values: profile.map((p) => to("temperature", p.tempC)) }],
      },
    });
  return { charts, evenTemp: even ? (coldest + warmest) / 2 : null };
}

/** The figures of a chosen stretch: its time, depths, the gas it took and the fastest ascent in it. */
function RangeStats({ view, range: [a, b], onClear }: { view: DiveView; range: [number, number]; onClear: () => void }) {
  const { show } = useUnits();
  const t = useT();
  const part = view.profile.slice(a, b + 1);
  const minutesLong = part[part.length - 1].tMin - part[0].tMin;
  // Time-weighted mean depth over the stretch.
  let area = 0;
  for (let i = 1; i < part.length; i++) area += ((part[i].depthM + part[i - 1].depthM) / 2) * (part[i].tMin - part[i - 1].tMin);
  const avgDepth = minutesLong > 0 ? area / minutesLong : part[0].depthM;
  const maxDepth = Math.max(...part.map((p) => p.depthM));
  const maxAscent = Math.max(0, ...part.map((p) => p.ascentMMin));
  const first = part.find((p) => p.tankBar !== null)?.tankBar ?? null;
  const last = [...part].reverse().find((p) => p.tankBar !== null)?.tankBar ?? null;
  const used = first !== null && last !== null && first > last ? first - last : null;
  // Surface litres a minute, with one tank of known size: bar used × litres ÷ (minutes × ambient bar).
  const volume = view.tanks.length === 1 ? view.tanks[0].volumeL : null;
  const rmv = used !== null && volume && minutesLong > 0 ? (used * volume) / (minutesLong * (1 + avgDepth / 10)) : null;
  return (
    <div className="range-stats">
      <span>
        {t("range.time")} <strong>{minutes(part[0].tMin)}–{minutes(part[part.length - 1].tMin)}</strong> ({minutes(minutesLong)})
      </span>
      <span>
        {t("range.depth")} <strong>{show("depth", avgDepth)}</strong> / <strong>{show("depth", maxDepth)}</strong>
      </span>
      {used !== null && (
        <span>
          {t("range.gas")} <strong>{show("pressure", used)}</strong>
        </span>
      )}
      {rmv !== null && (
        <span>
          RMV <strong>{show("flow", rmv)}</strong>
        </span>
      )}
      <span>
        {t("range.ascent")} <strong>{show("speed", maxAscent)}</strong>
      </span>
      <button type="button" className="button" onClick={onClear}>
        {t("range.clear")}
      </button>
    </div>
  );
}
