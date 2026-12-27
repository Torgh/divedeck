"use client";

import { type KeyboardEvent, memo, type PointerEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { useT } from "@/lib/i18n/useLang";

export interface Series {
  key: string;
  label: string;
  /** A CSS colour, normally a series token: var(--series-1). */
  color: string;
  values: (number | null)[];
  /** Thinner and quieter, for a trend line beside the data. */
  muted?: boolean;
  /** Draw a dot at every value (for one value per dive). */
  dots?: boolean;
  /** Fill between the line and zero, fading in towards the line's far side (the depth: darker deeper). */
  area?: boolean;
}

export interface ChartProps {
  /** Names the chart for screen readers and the table view. */
  title: string;
  x: number[];
  series: Series[];
  formatX: (x: number) => string;
  formatY: (y: number) => string;
  /** The x-axis label's unit, e.g. "min" or "dive". */
  xUnit: string;
  height?: number;
  /** Depth grows downwards. */
  invertY?: boolean;
  /** Always include these values in the y range (e.g. 0). */
  includeY?: number[];
  /** Horizontal reference lines, e.g. the ppO2 limits; their short labels sit in the right margin. */
  refLines?: { y: number; label: string }[];
  /** Fixed x tick positions (e.g. whole dive numbers) instead of round values. */
  xTicks?: number[];
  /** Reference labels in a right margin, kept also without any so stacked charts share one time axis; else they sit on their lines. */
  labelMargin?: boolean;
  /** Highlighted x ranges, e.g. fast ascents, in a status colour, always with a label. */
  bands?: { from: number; to: number; label: string; color: string }[];
  /** Vertical events, e.g. gas switches. */
  markers?: { x: number; label: string }[];
  /** The hovered index, when several charts share one crosshair. */
  hover?: number | null;
  onHover?: (index: number | null) => void;
  /** Extra lines in the tooltip (values not plotted on this chart). */
  extraRows?: (index: number) => { label: string; value: string }[];
  /** At most this many rows in the table view (evenly spaced). */
  tableRows?: number;
  /** A chosen stretch, as indexes into x (first, last), drawn shaded. */
  selection?: [number, number] | null;
  /** Dragging across the chart, or the arrow keys with Shift, choose a stretch; a tap or Escape clears it. */
  onSelect?: (range: [number, number] | null) => void;
}

const PAD = { top: 12, right: 16, bottom: 26, left: 44 };
/** Room in the right margin for reference-line labels, so they never sit on the data. */
const REF_LABEL_W = 64;

/** About `count` round tick values, from one at or below `min` to one at or above `max`. */
export function niceTicks(min: number, max: number, count = 5): number[] {
  if (!(max > min)) return [min];
  const raw = (max - min) / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? 10 * power;
  const ticks: number[] = [];
  const last = Math.ceil(max / step - 1e-9) * step;
  for (let v = Math.floor(min / step + 1e-9) * step; v <= last + step * 1e-9; v += step) ticks.push(Number(v.toFixed(10)));
  return ticks;
}

/** About how wide a band's label is (11px text). */
const labelWidth = (text: string) => text.length * 6;

/**
 * Where a band's label goes: from the band's start or back from its end, along the top or the bottom,
 * whichever first keeps clear of the lines (points in chart pixels), else the clearest of them.
 */
export function placeBandLabel(
  band: { x0: number; x1: number },
  label: string,
  points: [number, number][],
  plot: { left: number; right: number; top: number; bottom: number },
  /** Vertical lines (gas switches) to keep off. */
  upright: number[] = [],
): { x: number; y: number; anchor: "start" | "end" } {
  const w = labelWidth(label);
  const spots = [plot.top + 14, plot.bottom - 6].flatMap((y) => [
    { x: band.x0, y, anchor: "start" as const },
    { x: band.x1, y, anchor: "end" as const },
  ]);
  let best = spots[0];
  let most = -Infinity;
  for (const s of spots) {
    const from = s.anchor === "start" ? s.x : s.x - w;
    if (from < plot.left || from + w > plot.right) continue;
    // The text's middle is about 4px above its baseline. Between two points the line is anywhere from one to the other.
    let gap = upright.some((x) => x > from - 4 && x < from + w + 4) ? 5 : Infinity;
    for (let i = 0; i < points.length; i++) {
      const [ax, ay] = points[i];
      const [bx, by] = points[Math.min(i + 1, points.length - 1)];
      // bx < ax: the next series starts here.
      if (bx < ax || bx < from - 4 || ax > from + w + 4) continue;
      const [lo, hi] = [Math.min(ay, by), Math.max(ay, by)];
      const mid = s.y - 4;
      gap = Math.min(gap, mid < lo ? lo - mid : mid > hi ? mid - hi : 0);
    }
    if (gap >= 10) return s;
    if (gap > most) [best, most] = [s, gap];
  }
  return best;
}

/** The index of the x value nearest to `value` (x sorted ascending). */
export function nearestIndex(x: number[], value: number): number {
  let lo = 0;
  let hi = x.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (x[mid] < value) lo = mid;
    else hi = mid;
  }
  return Math.abs(x[lo] - value) <= Math.abs(x[hi] - value) ? lo : hi;
}

/**
 * Where a key takes the crosshair, from `hover` among `count` values: the arrows go by one, Page Up and
 * Page Down by ten, Home and End to the ends. With Shift they choose a stretch from `anchor`, where
 * Shift was first used; on a chart that has none to choose, Shift makes an arrow go by ten. Null: not a key for the chart.
 */
export function chartKey(
  e: { key: string; shiftKey: boolean },
  { hover, anchor, count, chooses }: { hover: number | null; anchor: number | null; count: number; chooses: boolean },
): { hover: number | null; anchor: number | null; range?: [number, number] | null } | null {
  if (!count) return null;
  if (e.key === "Escape") return { hover: null, anchor: null, ...(chooses ? { range: null } : {}) };
  const step = e.key.startsWith("Page") || (e.shiftKey && !chooses) ? 10 : 1;
  let to: number;
  if (e.key === "ArrowRight" || e.key === "PageUp") to = Math.min(count - 1, (hover ?? -1) + step);
  else if (e.key === "ArrowLeft" || e.key === "PageDown") to = Math.max(0, (hover ?? count) - step);
  else if (e.key === "Home") to = 0;
  else if (e.key === "End") to = count - 1;
  else return null;
  if (!e.shiftKey || !chooses) return { hover: to, anchor: null };
  const from = anchor ?? hover ?? to;
  return { hover: to, anchor: from, range: from === to ? null : from < to ? [from, to] : [to, from] };
}

// The same empty list every time: a new one would draw the chart anew.
const NO_VALUES: number[] = [];
const NO_REF_LINES: NonNullable<ChartProps["refLines"]> = [];
const NO_BANDS: NonNullable<ChartProps["bands"]> = [];
const NO_MARKERS: NonNullable<ChartProps["markers"]> = [];

/**
 * A line chart with a crosshair. Only the crosshair and the tooltip follow the pointer: the drawing
 * and the table stay as they are while the props keep their identity (see ProfileCharts).
 */
export function LineChart(props: ChartProps) {
  const t = useT();
  const { title, x, series, formatX, formatY, xUnit, height = 200, invertY, includeY = NO_VALUES, refLines = NO_REF_LINES, bands = NO_BANDS, markers = NO_MARKERS } = props;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [ownHover, setOwnHover] = useState<number | null>(null);
  const hover = props.onHover ? (props.hover ?? null) : ownHover;
  const setHover = props.onHover ?? setOwnHover;
  const tableId = useId();
  // useId's colons and guillemets don't belong in url(#…).
  const gradId = `g${tableId.replace(/[^\w-]/g, "")}`;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const right = PAD.right + (props.labelMargin ? REF_LABEL_W : 0);
  const { xs, ys, yTicks, xTicks } = useMemo(() => {
    const values = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
    const all = [...values, ...includeY, ...refLines.map((r) => r.y)];
    let lo = all.length ? Math.min(...all) : 0;
    let hi = all.length ? Math.max(...all) : 1;
    if (hi === lo) [lo, hi] = [lo - 1, hi + 1];
    const ticks = niceTicks(lo, hi);
    lo = Math.min(lo, ticks[0]);
    hi = Math.max(hi, ticks[ticks.length - 1]);
    const x0 = x[0] ?? 0;
    const x1 = x.length > 1 ? x[x.length - 1] : x0 + 1;
    const innerW = width - PAD.left - right;
    const innerH = height - PAD.top - PAD.bottom;
    const sx = (v: number) => PAD.left + ((v - x0) / (x1 - x0 || 1)) * innerW;
    const sy = (v: number) => PAD.top + (invertY ? (v - lo) / (hi - lo) : (hi - v) / (hi - lo)) * innerH;
    const xTicks = props.xTicks ?? niceTicks(x0, x1, Math.max(2, Math.floor(innerW / 80))).filter((t) => t >= x0 && t <= x1);
    return { xs: sx, ys: sy, yTicks: ticks, xTicks };
  }, [series, includeY, refLines, x, width, height, invertY, right, props.xTicks]);

  const indexAt = (clientX: number): number | null => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect || !x.length) return null;
    const x0 = x[0];
    const x1 = x[x.length - 1];
    const ratio = (clientX - rect.left - PAD.left) / (rect.width - PAD.left - right);
    return nearestIndex(x, x0 + ratio * (x1 - x0));
  };
  const pick = (clientX: number) => {
    const i = indexAt(clientX);
    if (i !== null) setHover(i);
    return i;
  };
  // Where a drag started (an index), while one goes on.
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const ordered = (a: number, b: number): [number, number] => (a < b ? [a, b] : [b, a]);

  // Where Shift with the arrow keys started choosing.
  const [anchor, setAnchor] = useState<number | null>(null);
  const onKey = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const next = chartKey(e, { hover, anchor, count: x.length, chooses: !!props.onSelect });
    if (!next) return;
    setHover(next.hover);
    setAnchor(next.anchor);
    if (next.range !== undefined) props.onSelect?.(next.range);
    e.preventDefault();
  };

  const rows = (i: number) => [
    ...series.flatMap((s) => (s.values[i] === null ? [] : [{ label: s.label, value: formatY(s.values[i]!), color: s.color }])),
    ...(props.extraRows?.(i) ?? []).map((r) => ({ ...r, color: null as string | null })),
  ];

  const innerBottom = height - PAD.bottom;
  const hx = hover !== null && x[hover] !== undefined ? xs(x[hover]) : null;

  return (
    <div className="chart" ref={box}>
      {series.length >= 2 && (
        <div className="legend" aria-hidden="true">
          {series.map((s) => (
            <span key={s.key}>
              <span className="key" style={{ background: s.color, height: s.muted ? 1 : 2 }} />
              {s.label}
            </span>
          ))}
        </div>
      )}
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={t(props.onSelect ? "chart.ariaChoose" : "chart.aria", { title })}
        aria-describedby={tableId}
        tabIndex={0}
        onPointerDown={(e: PointerEvent) => {
          if (!props.onSelect) return;
          const i = indexAt(e.clientX);
          if (i === null) return;
          setDragFrom(i);
          setAnchor(null);
          (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e: PointerEvent) => {
          const i = pick(e.clientX);
          if (dragFrom !== null && i !== null && Math.abs(i - dragFrom) > 1) props.onSelect?.(ordered(dragFrom, i));
        }}
        onPointerUp={(e: PointerEvent) => {
          if (dragFrom === null) return;
          const i = indexAt(e.clientX);
          // A tap (no real drag) clears the stretch.
          props.onSelect?.(i !== null && Math.abs(i - dragFrom) > 1 ? ordered(dragFrom, i) : null);
          setDragFrom(null);
        }}
        onPointerLeave={() => {
          if (dragFrom === null) setHover(null);
        }}
        style={props.onSelect ? { touchAction: "pan-y", cursor: "crosshair" } : undefined}
        onKeyDown={onKey}
        onBlur={() => {
          setHover(null);
          setAnchor(null);
        }}
      >
        {props.selection && x[props.selection[0]] !== undefined && x[props.selection[1]] !== undefined && (
          <rect
            className="selection"
            x={xs(x[props.selection[0]])}
            y={PAD.top}
            width={Math.max(2, xs(x[props.selection[1]]) - xs(x[props.selection[0]]))}
            height={innerBottom - PAD.top}
          />
        )}
        <Drawing {...{ x, series, formatX, formatY, width, height, invertY, refLines, bands, markers, xs, ys, xTicks, yTicks, right, gradId }} labelMargin={props.labelMargin} />
        {hx !== null && hover !== null && (
          <g pointerEvents="none">
            <line x1={hx} x2={hx} y1={PAD.top} y2={innerBottom} stroke="var(--fg-2)" strokeWidth={1} />
            {series.map((s) =>
              s.values[hover] === null || s.muted ? null : (
                <circle key={`h${s.key}`} cx={hx} cy={ys(s.values[hover]!)} r={4.5} fill={s.color} stroke="var(--surface)" strokeWidth={2} />
              ),
            )}
          </g>
        )}
      </svg>
      {hx !== null && hover !== null && (
        <div className="tooltip" style={{ left: Math.min(hx + 12, width - 170), top: PAD.top }}>
          <div className="head">{formatX(x[hover])}</div>
          {rows(hover).map((r) => (
            <div className="row" key={r.label}>
              {r.color ? <span className="legend"><span className="key" style={{ background: r.color }} /></span> : null}
              <strong>{r.value}</strong>
              <span className="secondary">{r.label}</span>
            </div>
          ))}
        </div>
      )}
      <ChartTable {...{ title, x, series, formatX, formatY, xUnit }} id={tableId} rows={props.tableRows} />
    </div>
  );
}

interface DrawingProps extends Pick<ChartProps, "x" | "series" | "formatX" | "formatY" | "invertY" | "labelMargin"> {
  width: number;
  height: number;
  refLines: NonNullable<ChartProps["refLines"]>;
  bands: NonNullable<ChartProps["bands"]>;
  markers: NonNullable<ChartProps["markers"]>;
  /** The scales, from a value to a pixel. */
  xs: (v: number) => number;
  ys: (v: number) => number;
  xTicks: number[];
  yTicks: number[];
  /** The right margin. */
  right: number;
  gradId: string;
}

/** Everything drawn but the crosshair and the chosen stretch. */
const Drawing = memo(function Drawing({ x, series, formatX, formatY, width, height, invertY, labelMargin, refLines, bands, markers, xs, ys, xTicks, yTicks, right, gradId }: DrawingProps) {
  const innerBottom = height - PAD.bottom;
  // Reference labels in the margin, pushed apart when two limits are close (ppO2 1.4 and 1.6).
  const refLabelY: number[] = [];
  [...refLines]
    .map((r, i) => ({ i, y: ys(r.y) }))
    .sort((a, b) => a.y - b.y)
    .forEach((r, k, all) => {
      refLabelY[r.i] = k ? Math.max(r.y, refLabelY[all[k - 1].i] + 13) : r.y;
    });

  // Areas: each unbroken run of values, closed along the zero line.
  const areas = series.map((s) => {
    if (!s.area) return "";
    let d = "";
    let run: string[] = [];
    const close = (lastX: number) => {
      if (run.length > 1) d += `M${run[0].split(",")[0]},${ys(0).toFixed(1)}L${run.join("L")}L${lastX.toFixed(1)},${ys(0).toFixed(1)}Z`;
      run = [];
    };
    let lastX = 0;
    s.values.forEach((v, i) => {
      if (v === null) return close(lastX);
      lastX = xs(x[i]);
      run.push(`${lastX.toFixed(1)},${ys(v).toFixed(1)}`);
    });
    close(lastX);
    return d;
  });

  const paths = series.map((s) => {
    let d = "";
    let pen = false;
    s.values.forEach((v, i) => {
      if (v === null) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${xs(x[i]).toFixed(1)},${ys(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  });

  // A band close after the one before it goes without a label. The bottom row is the markers' when there are any.
  const linePoints = bands.length ? series.flatMap((s) => s.values.flatMap((v, i): [number, number][] => (v === null ? [] : [[xs(x[i]), ys(v)]]))) : [];
  const plot = { left: PAD.left, right: width - right, top: PAD.top, bottom: height - PAD.bottom - (markers.length ? 14 : 0) };
  const bandLabels = bands.flatMap((b, i) =>
    i === 0 || xs(b.from) - xs(bands[i - 1].to) > 70 ? [{ key: i, label: b.label, ...placeBandLabel({ x0: xs(b.from), x1: xs(b.to) }, b.label, linePoints, plot, markers.map((m) => xs(m.x))) }] : [],
  );

  return (
    <>
      {yTicks.map((t) => (
        <g key={`y${t}`}>
          <line x1={PAD.left} x2={width - right} y1={ys(t)} y2={ys(t)} stroke="var(--grid)" strokeWidth={1} />
          <text className="tick" x={PAD.left - 6} y={ys(t)} dy="0.32em" textAnchor="end">
            {formatY(t)}
          </text>
        </g>
      ))}
      {xTicks.map((t) => (
        <text key={`x${t}`} className="tick" x={xs(t)} y={innerBottom + 16} textAnchor="middle">
          {formatX(t)}
        </text>
      ))}
      {bands.map((b, i) => (
        <g key={`b${i}`}>
          <rect x={xs(b.from)} y={PAD.top} width={Math.max(2, xs(b.to) - xs(b.from))} height={innerBottom - PAD.top} fill={b.color} opacity={0.14} />
          <rect x={xs(b.from)} y={PAD.top} width={Math.max(2, xs(b.to) - xs(b.from))} height={3} fill={b.color} />
        </g>
      ))}
      {refLines.map((r, i) => (
        <g key={`r${r.y}`}>
          <line x1={PAD.left} x2={width - right} y1={ys(r.y)} y2={ys(r.y)} stroke="var(--axis)" strokeWidth={1} />
          {labelMargin ? (
            <text className="ref-label" x={width - right + 6} y={refLabelY[i]} dy="0.32em">
              {r.label}
            </text>
          ) : (
            <text className="ref-label on-line" x={width - right} y={ys(r.y) - 5} textAnchor="end">
              {r.label}
            </text>
          )}
        </g>
      ))}
      {markers.map((m, i) => (
        <g key={`m${i}`}>
          <line x1={xs(m.x)} x2={xs(m.x)} y1={PAD.top} y2={innerBottom} stroke="var(--axis)" strokeWidth={1} />
          <text className="marker-label" x={xs(m.x) + 4} y={innerBottom - 6}>
            {m.label}
          </text>
        </g>
      ))}
      <line x1={PAD.left} x2={width - right} y1={innerBottom} y2={innerBottom} stroke="var(--axis)" strokeWidth={1} />
      {series.map((s, i) =>
        s.area ? (
          <g key={`a${s.key}`}>
            <defs>
              {/* Light by zero, stronger towards the far end of the axis (with depth, the bottom). */}
              <linearGradient id={`${gradId}-${s.key}`} x1="0" y1={invertY ? "0" : "1"} x2="0" y2={invertY ? "1" : "0"}>
                <stop offset="0%" style={{ stopColor: s.color, stopOpacity: 0.04 }} />
                <stop offset="100%" style={{ stopColor: s.color, stopOpacity: 0.32 }} />
              </linearGradient>
            </defs>
            <path d={areas[i]} fill={`url(#${gradId}-${s.key})`} stroke="none" />
          </g>
        ) : null,
      )}
      {series.map((s, i) => (
        <path
          key={s.key}
          d={paths[i]}
          fill="none"
          stroke={s.color}
          strokeWidth={s.muted ? 1 : 2}
          strokeLinejoin="round"
          strokeLinecap="round"
          opacity={s.muted ? 0.8 : 1}
        />
      ))}
      {series.map((s) =>
        s.dots
          ? s.values.map((v, i) =>
              v === null ? null : (
                <circle key={`${s.key}${i}`} cx={xs(x[i])} cy={ys(v)} r={4} fill={s.color} stroke="var(--surface)" strokeWidth={2} />
              ),
            )
          : null,
      )}
      {/* Over the areas and lines, on a halo of the card's colour. */}
      {bandLabels.map((l) => (
        <text key={l.key} className="band-label" x={l.x} y={l.y} textAnchor={l.anchor}>
          {l.label}
        </text>
      ))}
    </>
  );
});

/** The chart's values as a table, for screen readers and anyone who wants the numbers. */
const ChartTable = memo(function ChartTable({ id, title, x, series, formatX, formatY, xUnit, rows = 120 }: Pick<ChartProps, "title" | "x" | "series" | "formatX" | "formatY" | "xUnit"> & { id: string; rows?: number }) {
  const t = useT();
  const step = Math.max(1, Math.ceil(x.length / rows));
  return (
    <details className="table-view" id={id}>
      <summary>{t("chart.table", { title })}</summary>
      <div className="table-scroll">
        <table className="log">
          <thead>
            <tr>
              <th>{xUnit}</th>
              {series.map((s) => (
                <th key={s.key} className="num">
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {x.map((xv, i) =>
              i % step === 0 || i === x.length - 1 ? (
                <tr key={i}>
                  <td>{formatX(xv)}</td>
                  {series.map((s) => (
                    <td key={s.key} className="num">
                      {s.values[i] === null ? "–" : formatY(s.values[i]!)}
                    </td>
                  ))}
                </tr>
              ) : null,
            )}
          </tbody>
        </table>
      </div>
    </details>
  );
});
