"use client";

import type { Drill } from "@/lib/drills";
import Link from "next/link";
import { useState } from "react";
import { Findings } from "@/components/Findings";
import { GetStarted } from "@/components/GetStarted";
import { LatestDive } from "@/components/LatestDive";
import { TodayDives } from "@/components/TodayDives";
import { Icon } from "@/components/Icons";
import { TripCard } from "@/components/TripCard";
import { LineChart } from "@/components/LineChart";
import { SummaryTiles } from "@/components/SummaryTiles";
import { onPhone } from "@/components/phone";
import { api, useLive } from "@/components/useLive";
import { localNow, OnTripNow } from "@/components/OnTripNow";
import { AttentionStrip } from "@/components/AttentionStrip";
import { TREND_MIN_DEPTH_M } from "@/lib/analysis";
import { attentionItems } from "@/lib/attention";
import { ClockCheck } from "@/components/ClockCheck";
import type { ClockFinding } from "@/lib/clockCheck";
import type { KitReminder } from "@/lib/kitReminders";
import type { diveStreak, FlightAhead, NoFly, stillToFill } from "@/lib/onTrip";
import { daysSince, GOAL_KEPT, REFRESHER_DAYS } from "@/lib/progressPath";
import { nextDiveFocus, type TypicalLine, typicalLines } from "@/lib/typical";
import { useUnits } from "@/components/Units";
import { useSettings } from "@/components/useSettings";
import type { Quantity } from "@/lib/measure";
import { formatNumber, formatSeconds } from "@/lib/format";
import type { Key } from "@/lib/i18n";
import { rich } from "@/lib/i18n/rich";
import { useLang, useT } from "@/lib/i18n/useLang";
import { divesMissingData, type TodoKind } from "@/lib/record";
import type { TripRow, TripView } from "@/lib/tripViews";
import type { LogView, ProgressSeries } from "@/lib/views";
import { Command } from "@/components/Command";

type Data = LogView & { version: string; dataFolder: string; reminders: KitReminder[]; clock: ClockFinding[]; drills: Drill[] };
type Todo = Data["todos"][number];

const UNIT: Record<string, string> = { rmvLMin: "L/min", maxAscentRateMMin: "m/min", safetyStopS: "s", score: "" };
/** The metrics' names without "(s)": seconds are shown as minutes and seconds. */
const metricName = (metric: ProgressSeries["metric"] | TypicalLine["metric"], t: ReturnType<typeof useT>) => t(`progress.metric.${metric}`).replace(/ \(s\)$/, "");
/** The metrics shown in the diver's units; the others (seconds, the score) are the same everywhere. */
const QUANTITY: Partial<Record<string, Quantity>> = { rmvLMin: "flow", maxAscentRateMMin: "speed" };

/** A progress series in the diver's units: its values, a value, its unit and its title. */
function useSeriesUnits(p: ProgressSeries) {
  const { value, unit } = useUnits();
  const t = useT();
  const lang = useLang();
  const quantity = QUANTITY[p.metric];
  // Seconds are drawn in minutes, for an axis of round numbers.
  const to = (v: number) => (quantity ? value(quantity, v) : p.metric === "safetyStopS" ? v / 60 : v);
  const shown = quantity ? unit(quantity) : UNIT[p.metric];
  const label = metricName(p.metric, t);
  const title = quantity ? label.replace(UNIT[p.metric], shown) : label;
  const text = (v: number, withUnit = true) => (shown === "s" ? formatSeconds(v * 60, lang) : formatNumber(v, shown.startsWith("cu ft") ? 2 : 1, withUnit ? shown : "", lang));
  return { to, unit: shown, title, text };
}

/** The trips under way or coming, each with how far its preparation is. */
function UpcomingTrips() {
  const { data } = useLive<{ version: string; trips: TripRow[] }>("/api/trips");
  const t = useT();
  const trips = data?.trips.filter((trip) => trip.when === "now" || trip.when === "upcoming") ?? [];
  if (!trips.length) return null;
  return (
    <section className="trip-cards" aria-label={t("dash.upcoming")}>
      {trips.map((trip) => (
        <TripCard key={trip.id} trip={trip} />
      ))}
    </section>
  );
}

/** During a trip (or the day before it): today's or tomorrow's dives, at the top. */
/** Flying after diving, days in a row, and what the last day's dives still miss. */
function TripNow({ latest }: { latest: string }) {
  const [now] = useState(() => localNow());
  const { data } = useLive<{ version: string; noFly: NoFly | null; flight: FlightAhead | null; streak: ReturnType<typeof diveStreak>; toFill: ReturnType<typeof stillToFill> }>(`/api/dives/today?now=${now}`);
  const trips = useLive<{ version: string; trips: TripRow[] }>("/api/trips").data?.trips;
  if (!data || !trips) return null;
  // On the phone the latest dive has its own card on top (mobile/src/screens/home.tsx).
  const toFill = onPhone() ? data.toFill.filter((d) => d.id !== latest) : data.toFill;
  return <OnTripNow noFly={data.noFly} flight={data.flight} streak={data.streak} toFill={toFill} onTrip={trips.some((x) => x.when === "now")} diveHref={(id) => `/dives/${id}#went`} />;
}

function DiveDay() {
  const { data } = useLive<{ version: string; trips: TripRow[] }>("/api/trips");
  const trip = data?.trips.find((x) => x.when === "now" || (x.when === "upcoming" && (x.daysUntil ?? 99) <= 1));
  return trip ? <DiveDayOf id={trip.id} /> : null;
}

function DiveDayOf({ id }: { id: string }) {
  const { data } = useLive<TripView & { version: string }>(`/api/trips/${id}`);
  return data ? <TodayDives trip={data} now={new Date()} /> : null;
}

const TODO_COPY: Record<TodoKind, { title: Key; why: Key }> = {
  "tank-volume": { title: "dash.todo.tank", why: "dash.todo.tankWhy" },
  gas: { title: "dash.todo.gas", why: "dash.todo.gasWhy" },
  site: { title: "dash.todo.site", why: "dash.todo.siteWhy" },
  review: { title: "dash.todo.review", why: "dash.todo.reviewWhy" },
};

function DiveLinks({ todo }: { todo: Todo }) {
  const t = useT();
  return (
    <span className="why">
      {todo.seqs.slice(0, 8).map((seq, i) => (
        <span key={seq}>
          {i ? ", " : ""}
          <Link href={`/dives/${todo.dives[i]}`}>#{seq}</Link>
        </span>
      ))}
      {todo.seqs.length > 8 ? ` ${t("dash.andMore", { n: todo.seqs.length - 8 })}` : ""}
    </span>
  );
}

/** One value for every dive that misses it: most divers use the same tank and gas all along. */
/** What a "Save for N dives" just changed, so it can be undone. */
interface BulkSave {
  field: "tankVolumeL" | "gas";
  dives: string[];
  seqs: number[];
  text: string;
}

function SaveForAll({
  todo,
  field,
  label,
  placeholder,
  onSaved,
}: {
  todo: Todo;
  field: BulkSave["field"];
  label: string;
  placeholder: string;
  onSaved: (done: BulkSave) => void;
}) {
  const t = useT();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const n = todo.dives.length;

  async function save() {
    const raw = value.trim().replace(",", ".");
    if (field === "tankVolumeL" && !(Number(raw) > 0)) {
      setFailure(t("dash.badTank"));
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      for (const id of todo.dives) await api(`/api/dives/${id}`, "PATCH", { [field]: field === "tankVolumeL" ? Number(raw) : raw });
      setValue("");
      onSaved({ field, dives: todo.dives, seqs: todo.seqs, text: field === "tankVolumeL" ? `${Number(raw)} L` : raw });
    } catch (err) {
      setFailure((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <label>
        {label}
        <input value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} inputMode={field === "tankVolumeL" ? "decimal" : "text"} />
      </label>
      <button className="button primary" type="button" disabled={busy || !value.trim()} onClick={save}>
        {busy ? t("common.saving") : n === 1 ? t("dash.saveOne") : t("dash.saveFor", { n })}
      </button>
      {failure && (
        <span role="alert" style={{ color: "var(--critical)", flexBasis: "100%" }}>
          {failure}
        </span>
      )}
    </>
  );
}

/** A debrief here with an API key; with a subscription, the command to run in Claude Code or Codex. */
function DebriefAction({ todo, onSaved }: { todo: Todo; onSaved: () => void }) {
  const { settings } = useSettings();
  const t = useT();
  const lang = useLang();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const provider = settings?.providers.find((p) => p.id === settings.provider);
  const last = todo.dives.length - 1;
  // On the phone a debrief comes from the PC; until then there is one from the numbers, and Claude to ask.
  if (onPhone())
    return (
      <Link className="button" href={`/dives/${todo.dives[last]}`}>
        {t("dash.debriefOf", { seq: todo.seqs[last] })}
      </Link>
    );
  if (!provider) return null;
  if (!provider.usesApi || !provider.key) {
    return (
      <span className="muted">
        {t("dash.inApp", { app: provider.app ?? "Claude Code / Codex" })} <Command text={`/mcp__divedeck__dive-review ${todo.seqs[last]}`} />
      </span>
    );
  }
  async function ask() {
    setBusy(true);
    setFailure(null);
    try {
      await api("/api/coach/review", "POST", { diveId: todo.dives[last], lang });
      onSaved();
    } catch (err) {
      setFailure((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button className="button" type="button" disabled={busy} onClick={ask}>
        {busy ? t("dash.debriefing") : t("dash.debriefOf", { seq: todo.seqs[last] })}
      </button>
      {failure && (
        <span role="alert" style={{ color: "var(--critical)", flexBasis: "100%" }}>
          {failure}
        </span>
      )}
    </>
  );
}

/**
 * "Saved 12 L for #1, #2, #3 · Undo": the dives had no value before (that is why they were listed),
 * so undoing removes it again. Stays until dismissed or undone, also when the to-do row is gone.
 */
function UndoBar({ done, onUndone, onDismiss }: { done: BulkSave; onUndone: () => void; onDismiss: () => void }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  async function undo() {
    setBusy(true);
    setFailure(null);
    try {
      for (const id of done.dives) await api(`/api/dives/${id}`, "PATCH", { [done.field]: null });
      onUndone();
    } catch (err) {
      setFailure((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="notice row" role="status" style={{ justifyContent: "space-between" }}>
      <span>
        {rich(t(done.field === "gas" ? "dash.savedGas" : "dash.saved", { value: done.text, dives: done.seqs.map((s) => `#${s}`).join(", ") }), {
          b: (s) => <strong>{s}</strong>,
        })}
      </span>
      <span className="row" style={{ gap: "0.5rem" }}>
        <button className="button" type="button" disabled={busy} onClick={undo}>
          {busy ? t("dash.undoing") : t("sites.undo")}
        </button>
        <button className="button" type="button" disabled={busy} onClick={onDismiss} aria-label={t("dash.dismiss")}>
          ×
        </button>
      </span>
      {failure && (
        <span role="alert" style={{ color: "var(--critical)", flexBasis: "100%" }}>
          {failure}
        </span>
      )}
    </div>
  );
}

/** Dives without a debrief: something to ask for, not something missing. */
function Debriefs({ todo, onSaved }: { todo: Todo; onSaved: () => void }) {
  const t = useT();
  return (
    <section className="card" aria-labelledby="debriefs-h">
      <h2 id="debriefs-h">{t("dash.debriefs")}</h2>
      <div className="todo-row">
        <div className="what">
          <strong>{t("dash.noDebrief", { n: todo.dives.length })}</strong>
          <span className="why">{t("dash.todo.reviewWhy")}</span>
          <DiveLinks todo={todo} />
        </div>
        <DebriefAction todo={todo} onSaved={onSaved} />
      </div>
    </section>
  );
}

function SortOut({ todos, onBulkSaved }: { todos: Todo[]; onBulkSaved: (done: BulkSave) => void }) {
  const t = useT();
  return (
    <section className="card" aria-labelledby="todo-h">
      <h2 id="todo-h">{t("todos.title")}</h2>
      {todos.map((todo) => (
        <div key={todo.kind} className="todo-row">
          <div className="what">
            <strong>{t(TODO_COPY[todo.kind].title)}</strong>
            <span className="why">{t(TODO_COPY[todo.kind].why)}</span>
            <DiveLinks todo={todo} />
          </div>
          {todo.kind === "tank-volume" && <SaveForAll todo={todo} field="tankVolumeL" label={t("dash.tankL")} placeholder="12" onSaved={onBulkSaved} />}
          {todo.kind === "gas" && <SaveForAll todo={todo} field="gas" label={t("details.gas")} placeholder="air, EAN32" onSaved={onBulkSaved} />}
          {todo.kind === "site" && (
            <Link className="button" href={`/dives/${todo.dives[0]}#details`}>
              {t("dash.fillIn", { seq: todo.seqs[0] })}
            </Link>
          )}
        </div>
      ))}
      {!onPhone() && (
        <p className="muted" style={{ marginBottom: 0 }}>
          {t("dash.orAsk")} <Command text="/mcp__divedeck__sort-out" />
        </p>
      )}
    </section>
  );
}

/** "worsening · 4.2 → 9.6 m/min", with an arrow for the direction and a colour for good or bad. */
function TrendNote({ p }: { p: ProgressSeries }) {
  const { to, text } = useSeriesUnits(p);
  const t = useT();
  if (!p.trend) return <span className="trend">{t("dash.trendAfter")}</span>;
  const { verdict, earlyAvg, recentAvg } = p.trend;
  if (verdict === "stable") return <span className="trend">{t("dash.verdict.stable")}</span>;
  const tone = verdict === "improving" ? "good" : verdict === "worsening" ? "warning" : "";
  return (
    <span className={`trend ${tone}`}>
      {recentAvg > earlyAvg ? Icon.up : recentAvg < earlyAvg ? Icon.down : null}
      {t(`dash.verdict.${verdict}`)} · {text(to(earlyAvg), false)} → {text(to(recentAvg))}
    </span>
  );
}

function ProgressChart({ p }: { p: ProgressSeries }) {
  const { to, unit, title, text } = useSeriesUnits(p);
  const t = useT();
  const lang = useLang();
  const x = p.points.map((pt) => pt.seq);
  const fit = p.fit;
  // The score can't leave 0–100, so neither does its trend line (nor the axis with it).
  const clamp = (v: number) => (p.metric === "score" ? Math.min(100, Math.max(0, v)) : v);
  const fitAt = (seq: number) => (fit ? to(clamp(fit[0].value + ((fit[1].value - fit[0].value) * (seq - fit[0].seq)) / (fit[1].seq - fit[0].seq || 1))) : null);
  const limit = to(10);
  // On a phone the title and the trend say it in two lines; the chart opens on a tap.
  const [open] = useState(() => typeof window === "undefined" || !window.matchMedia("(max-width: 600px)").matches);
  return (
    <details className="card fold-card" open={open}>
      <summary>
        <span className="chart-head stacked">
          <h3>{title}</h3>
          <TrendNote p={p} />
        </span>
      </summary>
      <LineChart
        title={title}
        x={x}
        xUnit={t("dash.dive")}
        formatX={(v) => `#${Math.round(v)}`}
        formatY={(v) => text(v)}
        height={180}
        includeY={p.metric === "score" ? [0, 100] : [0]}
        series={[
          { key: "value", label: title, color: "var(--series-1)", values: p.points.map((pt) => to(pt.value)), dots: true },
          ...(fit ? [{ key: "trend", label: t("dash.trend"), color: "var(--series-muted)", values: x.map(fitAt), muted: true }] : []),
        ]}
        xTicks={x.filter((_, i) => i % Math.ceil(x.length / 8) === 0 || i === x.length - 1)}
        refLines={p.metric === "maxAscentRateMMin" ? [{ y: limit, label: t("dash.limit", { value: `${formatNumber(limit, 0, "", lang)} ${unit}` }) }] : []}
      />
      <p className="muted" style={{ margin: "0.25rem 0 0", fontSize: "0.85rem" }}>
        {p.better !== "neutral" ? t(p.better === "lower" ? "dash.lower" : "dash.higher") : ""}
      </p>
    </details>
  );
}

function Progress({ data }: { data: Data }) {
  const t = useT();
  const charted = data.progress.filter((p) => p.points.length >= 2);
  const waiting = data.progress.filter((p) => p.points.length < 2);
  const label = (p: ProgressSeries) => t(`progress.metric.${p.metric}`);
  // The trends of the charted metrics are on their charts; the rest (recurring issues…) stays a list.
  const labels = charted.map((p) => `${label(p)}:`);
  const other = data.insights.filter((f) => !labels.some((l) => f.title.startsWith(l)));
  return (
    <section className="stack" aria-labelledby="prog-h">
      <div className="chart-head">
        <h2 id="prog-h" style={{ margin: 0 }}>
          {t("dash.progress")}
        </h2>
        {waiting.length > 0 && (
          <span className="muted">
            {waiting
              .map((p) =>
                p.metric === "rmvLMin" && p.points.length === 0 ? t("dash.rmvWaits", { metric: metricName(p.metric, t) }) : t("dash.secondDive", { metric: metricName(p.metric, t) }),
              )
              .join(" · ")}
          </span>
        )}
      </div>
      {other.length > 0 && (
        <div className="card">
          <Findings findings={other} />
        </div>
      )}
      <div className="grid cols-2">
        {charted.map((p) => (
          <ProgressChart key={p.metric} p={p} />
        ))}
      </div>
    </section>
  );
}

/** Too few dives for trends: the latest dive next to typical values, and one thing for the next dive. */
function FewDives({ data }: { data: Data }) {
  const t = useT();
  const lang = useLang();
  const { show } = useUnits();
  const counted = data.dives.filter((d) => !d.leftOut && d.maxDepthM >= 5);
  if (counted.length >= 3) return null;
  const latest = data.dives[data.dives.length - 1];
  const lines = typicalLines(latest);
  const focus = nextDiveFocus(latest);
  const value = (l: TypicalLine) =>
    l.metric === "rmvLMin" ? `${formatNumber(l.value, 1)} L/min` : l.metric === "maxAscentRateMMin" ? show("speed", l.value) : formatSeconds(l.value, lang);
  return (
    <section className="card stack" aria-labelledby="few-h">
      <h2 id="few-h">{t("few.title")}</h2>
      <p className="muted">{t("few.help", { n: 3 - counted.length })}</p>
      {lines.length > 0 && (
        <ul className="row-list">
          {lines.map((l) => (
            <li key={l.metric}>
              <span>
                <strong>{metricName(l.metric, t)}</strong> {value(l)}
                <span className="muted"> · {t(`few.typical.${l.metric}`)}</span>
              </span>
              <span className={`badge ${l.verdict === "work" ? "warning" : ""}`}>{t(`few.verdict.${l.verdict}`)}</span>
            </li>
          ))}
        </ul>
      )}
      <p>
        <strong>{t("few.next")}</strong> {t(`few.focus.${focus}`)}
      </p>
    </section>
  );
}

/** The habits recent dives asked to work on, and the skills to practise (the refresher is on the strip). */
function Goals({ goals, drills }: { goals: Data["goals"]; drills: Drill[] }) {
  const t = useT();
  if (!goals.length && !drills.length) return null;
  return (
    <section className="card stack" aria-labelledby="goals-h">
      <h2 id="goals-h">{t("goals.title")}</h2>
      {drills.length > 0 && <p style={{ margin: 0 }}>{t("drills.practise", { drills: drills.map((d) => t(`drills.${d}`)).join(", ") })}</p>}
      {goals.length > 0 && (
        <ul className="row-list">
          {goals.map((g) => (
            <li key={g.id}>
              <span>
                <strong>{t(`goals.${g.id}`)}</strong>
                <span className="muted">
                  {" · "}
                  {t("goals.setOn", { seq: g.setOn })}
                  {" · "}
                  {g.keptOn.length ? t("goals.kept", { dives: g.keptOn.map((s) => `#${s}`).join(", "), left: GOAL_KEPT - g.keptOn.length }) : t("goals.notYet")}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const SEEN_RULES = "divedeck.rulesSeen";

/** Once after an update: the new analysis rules that changed scores of dives already in the log. */
function WhatsNew({ changes }: { changes: Data["ruleChanges"] }) {
  const t = useT();
  const [seen, setSeen] = useState(() => (typeof window === "undefined" ? "" : (localStorage.getItem(SEEN_RULES) ?? "")));
  const fresh = changes.filter((c) => c.since > seen && c.dives.length);
  if (!fresh.length) return null;
  const dismiss = () => {
    const last = changes[changes.length - 1].since;
    localStorage.setItem(SEEN_RULES, last);
    setSeen(last);
  };
  return (
    <div className="notice row" role="status" style={{ justifyContent: "space-between" }}>
      <span>
        <strong>{t("rules.whatsNew")}</strong>{" "}
        {fresh.map((c) => (
          <span key={c.id}>
            {t(`rules.${c.id}`)} {t("rules.diveList", { dives: c.dives.map((s) => `#${s}`).join(", ") })}{" "}
          </span>
        ))}
      </span>
      <button className="button" type="button" onClick={dismiss} aria-label={t("dash.dismiss")}>
        ×
      </button>
    </div>
  );
}

export default function Dashboard() {
  const { data, error, loading, reload } = useLive<Data>("/api/dives");
  const [lastSave, setLastSave] = useState<BulkSave | null>(null);
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const t = useT();
  if (error && !data) return <div className="error" role="alert">{t("log.loadFailed", { error })}</div>;
  if (!data) return <p className="muted">{t("log.loading")}</p>;
  // The phone app has its own top of the dashboard, and its own way to the first dives.
  const phone = !!onPhone();
  const head = !phone && (
    <div className="page-head">
      <h1>{t("nav.dashboard")}</h1>
      <Link className="button primary" href="/import">
        {t("log.import")}
      </Link>
    </div>
  );
  if (!data.dives.length) {
    if (phone) return <UpcomingTrips />;
    return (
      <div className="stack">
        {head}
        <GetStarted dives={0} onImported={reload} hidden={<div className="notice">{rich(t("dash.empty"), { a: (s) => <Link href="/import">{s}</Link> })}</div>} />
        <UpcomingTrips />
        <p className="muted">{t("dash.dataFolder", { folder: data.dataFolder })}</p>
      </div>
    );
  }
  const { dives } = data;
  const latest = dives[dives.length - 1];
  // The first dives: the page is short, so nothing is said twice (no line on the strip about a card in
  // sight, no empty trends), and what the phone's own card on top asks for isn't asked again.
  const few = dives.filter((d) => !d.leftOut && d.maxDepthM >= TREND_MIN_DEPTH_M).length < 3;
  const askedOnTop = (todo: Todo) => phone && todo.kind !== "gas" && todo.dives.every((id) => id === latest.id) && (daysSince(latest.start, today) ?? 99) < 2;
  const missing = data.todos.filter((todo) => todo.kind !== "review" && !askedOnTop(todo));
  const undebriefed = data.todos.find((todo) => todo.kind === "review");
  return (
    <div className={`stack wide-page ${loading ? "loading" : ""}`} style={{ gap: "1.25rem" }}>
      {head}
      <AttentionStrip
        items={attentionItems({
          dives,
          clock: data.clock,
          reminders: data.reminders,
          todoDives: few ? 0 : divesMissingData(data.todos),
          daysSinceLastDive: daysSince(latest.start, today),
          refresherDays: REFRESHER_DAYS,
          drills: data.drills,
        })}
        href={(i) => (i.kind === "safety" ? `/dives/${i.id}` : i.kind === "clock" ? "#clock-h" : i.kind === "service" ? "/gear" : i.kind === "document" ? "/logbook#documents" : i.kind === "todos" ? "#todo-h" : "#goals-h")}
      />
      <TripNow latest={latest.id} />
      <DiveDay />
      <div className="dash-top">
        <UpcomingTrips />
        <LatestDive dive={latest} />
      </div>
      <SummaryTiles log={data} />
      <FewDives data={data} />
      <WhatsNew changes={data.ruleChanges} />
      <ClockCheck findings={data.clock} onFixed={reload} />
      <Goals goals={data.goals} drills={data.drills} />

      {lastSave && (
        <UndoBar
          done={lastSave}
          onDismiss={() => setLastSave(null)}
          onUndone={() => {
            setLastSave(null);
            void reload();
          }}
        />
      )}
      {missing.length > 0 && (
        <SortOut
          todos={missing}
          onBulkSaved={(done) => {
            setLastSave(done);
            void reload();
          }}
        />
      )}

      {undebriefed && <Debriefs todo={undebriefed} onSaved={reload} />}

      {!few && <Progress data={data} />}
      {!phone && <GetStarted dives={dives.length} onImported={reload} />}
    </div>
  );
}
