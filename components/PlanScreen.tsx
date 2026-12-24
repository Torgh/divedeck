"use client";

import { useMemo, useState } from "react";
import { SecondDive } from "@/components/SecondDive";
import { ASCENT_RATE_M_MIN, type GasPlan, planGas, rmvFromLog } from "@/lib/gasPlan";
import { type Dive, gasLabel } from "@/lib/dive";
import { formatDate, formatNumber } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/useLang";
import { type Kit, waterOf } from "@/lib/kit";
import { type TripPlan, type UpcomingTripDive, upcomingTripDives } from "@/lib/trip";
import { localDay } from "@/lib/tripViews";
import { prepareDive } from "@/lib/prep";
import { analyzeRecord, chronological, type DiveRecord, effectiveDive, parseGas } from "@/lib/record";
import { setTankL, usualTank } from "@/lib/usualTank";
import { estimateWeighting } from "@/lib/weighting";

const CHECKLIST_KEY = "divedeck-checklist";

/** Ticks of the checklist, kept in this browser or on the phone between openings (on the boat). */
function useTicks(): [Set<string>, (id: string) => void, () => void] {
  const [ticks, setTicks] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(CHECKLIST_KEY) ?? "[]") as string[]);
    } catch {
      return new Set();
    }
  });
  const store = (next: Set<string>) => {
    setTicks(next);
    try {
      localStorage.setItem(CHECKLIST_KEY, JSON.stringify([...next]));
    } catch {
      // not kept: the list still works for now
    }
  };
  const toggle = (id: string) => {
    const next = new Set(ticks);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    store(next);
  };
  return [ticks, toggle, () => store(new Set())];
}

const num = (text: string) => {
  const n = Number(text.trim().replace(",", "."));
  return text.trim() && Number.isFinite(n) ? n : null;
};

/** What each number can sensibly be: outside it there is no plan, and the field says why. */
const RANGE = { depth: [1, 150], tank: [1, 60], start: [20, 300], rmv: [5, 100] } as const;

/** Problems that mean "don't dive this plan"; the others are cautions. */
const STOP = new Set<GasPlan["problems"][number]>(["ppo2Unsafe", "notEnoughGas", "noBottomTime"]);

/** The gas of the last dive, as the gas field takes it; air when the log doesn't say. */
function lastGas(dive: Dive | undefined): string {
  const mix = dive && (dive.gasMixes[dive.tanks[0]?.mixId ?? ""] ?? Object.values(dive.gasMixes)[0]);
  return mix && mix.o2 !== 0.21 ? gasLabel(mix) : "air";
}

/** Plan the next dive, on the phone or the PC: gas (rock bottom, turn, MOD), what the log says, and a checklist. */
export function PlanScreen({ records, kit, now, trips = [] }: { records: DiveRecord[]; kit: Kit; now: Date; trips?: TripPlan[] }) {
  const t = useT();
  const lang = useLang();
  const log = useMemo(() => chronological(records).map((r) => ({ record: r, dive: effectiveDive(r), metrics: analyzeRecord(r).metrics })), [records]);
  const fromLog = rmvFromLog(log.map((d) => ({ leftOut: !!d.record.details.leaveOut, maxDepthM: d.metrics.maxDepthM, rmvLMin: d.metrics.rmvLMin, bottomRmvLMin: d.metrics.bottomRmvLMin })));
  const rmvLog = fromLog.rmv;
  const bottomLog = fromLog.bottom;
  const last = log.at(-1);
  const sites = [...new Set(log.flatMap((d) => (d.dive.site ? [d.dive.site] : [])))];

  // A trip coming up gives the next dive to plan; without one, the last dive logged.
  const tripDives = useMemo(() => upcomingTripDives(trips, localDay(now)), [trips, now]);
  const next = tripDives[0];
  const manyTrips = new Set(tripDives.map((d) => d.tripId)).size > 1;
  const [site, setSite] = useState(next?.site ?? last?.dive.site ?? "");
  const [depth, setDepth] = useState(next?.maxDepthM ? String(next.maxDepthM) : last ? String(Math.round(last.metrics.maxDepthM)) : "18");
  const [gas, setGas] = useState(() => (next ? (next.gas && parseGas(next.gas) ? next.gas : "air") : lastGas(last?.dive)));
  const pick = (d: UpcomingTripDive) => {
    if (d.site) setSite(d.site);
    if (d.maxDepthM) setDepth(String(d.maxDepthM));
    if (d.gas && parseGas(d.gas)) setGas(d.gas);
  };
  // The same tank as in the gas plans of the trips' dives.
  const usual = usualTank(records, kit);
  const [setId, setSetId] = useState(usual.setId ?? "");
  const set = kit.sets.find((s) => s.id === setId) ?? null;
  const [tank, setTank_] = useState(String(usual.tankL ?? 12));
  const [start, setStart] = useState(String(usual.startBar));
  const [useBottom, setUseBottom] = useState(false);
  const [rmvText, setRmvText] = useState(rmvLog !== null ? formatNumber(rmvLog, 1, "", lang) : "");
  const rmv = useBottom && bottomLog !== null ? bottomLog : num(rmvText);

  const mix = parseGas(gas);
  const depthM = num(depth);
  const tankL = num(tank);
  const startBar = num(start);
  const typed: [keyof typeof RANGE, string, number | null][] = [
    ["depth", depth, depthM],
    ["tank", tank, tankL],
    ["start", start, startBar],
    ["rmv", useBottom ? "" : rmvText, rmv],
  ];
  const outside = typed.filter(([field, text, x]) => text.trim() && (x === null || x < RANGE[field][0] || x > RANGE[field][1])).map(([field]) => field);
  const invalid = (field: keyof typeof RANGE) => (outside.includes(field) ? { "aria-invalid": true, "aria-describedby": `plan-bad-${field}` } : {});
  const plan = !outside.length && mix && depthM && tankL && startBar && rmv ? planGas({ depthM, tankL, startBar, rmvLMin: rmv, o2: mix.o2, he: mix.he }) : null;
  // The gas is worked out above from the fields here: a second plan from the log's last tank would contradict it.
  // The React Compiler keeps these from being worked out again on every keystroke elsewhere.
  const prep = prepareDive(records, { site: site.trim() || undefined, maxDepthM: outside.includes("depth") ? undefined : (depthM ?? undefined), gas }, now, lang, { gasNote: false });
  const siteWater = waterOf(kit, {}, site)?.water;
  const water = siteWater ?? set?.water ?? "salt";
  // Neither the site nor the set says: salt water is taken, which needs the most lead.
  const waterAssumed = !siteWater && !set?.water;
  const estimate = set ? estimateWeighting(kit, records, set, water, undefined, null, lang) : null;
  const [ticks, toggle, reset] = useTicks();
  const n = (x: number, digits = 1) => formatNumber(x, digits, "", lang);
  // Beside the numbers they are about, and not again under "From your log".
  const shown = plan ? plan.problems : [];
  const stop = shown.some((p) => STOP.has(p));
  const gasName = mix ? gasLabel({ id: "", name: "", ...mix }) : gas;

  const checks: { id: string; text: string }[] = [
    ...(set ? kit.items.filter((i) => set.itemIds.includes(i.id)).map((i) => ({ id: `item:${i.id}`, text: i.name })) : []),
    ...(estimate?.leadKg !== null && estimate?.leadKg !== undefined ? [{ id: "lead", text: t("checklist.lead", { kg: n(estimate.leadKg), water: t(`water.long.${water}`) }) }] : []),
    { id: "gas", text: t("checklist.gasSet", { gas: gasName }) },
    { id: "pressure", text: t("checklist.pressure", { bar: startBar ?? 200 }) },
    ...(plan ? [{ id: "plan", text: t("checklist.plan", { rb: plan.rockBottomBar, turn: plan.thirdsTurnBar }) }] : []),
    { id: "buddy", text: t("checklist.buddy") },
    { id: "weight", text: t("checklist.weightCheck") },
  ];
  const done = checks.filter((c) => ticks.has(c.id)).length;

  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div className="page-head">
        <h1>{t("plan.title")}</h1>
      </div>
      <p className="secondary" style={{ margin: 0 }}>
        {t("plan.intro")}
      </p>

      {tripDives.length > 0 && (
        <div className="trip-dives" role="group" aria-label={t("plan.fromTrip")}>
          <span className="muted">{t("plan.fromTrip")}</span>
          {tripDives.map((d) => (
            <button
              key={`${d.tripId}:${d.itemId}`}
              type="button"
              className="button small"
              aria-pressed={(d.site ?? site) === site && (!d.maxDepthM || String(d.maxDepthM) === depth)}
              onClick={() => pick(d)}
            >
              {[manyTrips ? d.trip : null, formatDate(d.date, false, lang), d.site, d.maxDepthM ? `${d.maxDepthM} m` : null].filter(Boolean).join(" · ")}
            </button>
          ))}
        </div>
      )}

      <div className="plan-grid">
        {/* The answer first, large: on a phone it stays in sight while the fields change. */}
        {plan && (
          <section className={`card plan-result ${stop ? "stop" : shown.length ? "warn" : ""}`} aria-label={t("plan.gasPlan")} aria-live="polite">
            <div>
              <span className="label">{t("plan.rockBottom")}</span>
              <strong>
                {plan.rockBottomBar} <small>bar</small>
              </strong>
            </div>
            <div>
              <span className="label">{t("plan.turn")}</span>
              <strong>
                {plan.thirdsTurnBar} <small>bar</small>
              </strong>
            </div>
            {shown.length > 0 && (
              <ul className="plan-problems">
                {shown.map((p) => (
                  <li key={p} className={STOP.has(p) ? "stop" : undefined}>
                    {t(`plan.problem.${p}`, { ppo2: n(plan.ppo2, 2), depth: n(depthM!), start: startBar ?? 0, rb: plan.rockBottomBar, end: n(plan.endM, 0) })}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <form className="form card" onSubmit={(e) => e.preventDefault()}>
          <label className="wide">
            {t("plan.site")}
            <input value={site} onChange={(e) => setSite(e.target.value)} list="plan-sites" />
            <datalist id="plan-sites">
              {sites.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </label>
          <label className="short">
            {t("plan.depth")}
            <input value={depth} onChange={(e) => setDepth(e.target.value)} inputMode="decimal" {...invalid("depth")} />
          </label>
          <label className="short">
            {t("plan.gas")}
            <input value={gas} onChange={(e) => setGas(e.target.value)} placeholder="air, EAN32" />
          </label>
          <label>
            {t("plan.set")}
            <select
              value={setId}
              onChange={(e) => {
                setSetId(e.target.value);
                const v = setTankL(kit, e.target.value);
                if (v) setTank_(String(v));
              }}
            >
              <option value="">{t("plan.noSet")}</option>
              {kit.sets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="short">
            {t("plan.tank")}
            <input value={tank} onChange={(e) => setTank_(e.target.value)} inputMode="decimal" {...invalid("tank")} />
          </label>
          <label className="short">
            {t("plan.start")}
            <input value={start} onChange={(e) => setStart(e.target.value)} inputMode="numeric" {...invalid("start")} />
          </label>
          <label>
            {t("plan.rmv")}
            <input value={useBottom && bottomLog !== null ? n(bottomLog) : rmvText} onChange={(e) => setRmvText(e.target.value)} inputMode="decimal" disabled={useBottom} {...invalid("rmv")} />
            <span className="muted">{rmvLog !== null ? t("plan.rmvFrom", { n: fromLog.dives }) : t("plan.rmvNone")}</span>
          </label>
          {bottomLog !== null && (
            <label className="wide check">
              <input type="checkbox" checked={useBottom} onChange={(e) => setUseBottom(e.target.checked)} /> {t("plan.useBottom", { rmv: n(bottomLog) })}
            </label>
          )}
          {outside.map((field) => (
            <p key={field} id={`plan-bad-${field}`} className="wide error" role="alert">
              {t("plan.outside", { field: t(`plan.${field}`), min: RANGE[field][0], max: RANGE[field][1] })}
            </p>
          ))}
          {!mix && gas.trim() && <p className="wide error">{t("plan.badGas")}</p>}
          {set && waterAssumed && (
            <p className="wide muted" style={{ margin: 0 }}>
              {site.trim() ? t("plan.waterAssumedSite", { site: site.trim() }) : t("plan.waterAssumed")}
            </p>
          )}
        </form>

        <div className="stack plan-more">
          {plan && depthM ? (
            <>
              <section className="card metric-card" aria-labelledby="gas-plan-h">
                <h3 id="gas-plan-h">{t("plan.gasPlan")}</h3>
                <div className="kv">
                  <span>{t("plan.atDepth", { depth: n(depthM) })}</span>
                  <strong>{t("plan.atDepthValue", { lmin: n(plan.atDepthLMin) })}</strong>
                </div>
                <div className="kv">
                  <span>{t("plan.gasLasts")}</span>
                  <strong>{t("plan.gasLastsValue", { min: plan.minutesAtDepth })}</strong>
                </div>
                <span className="foot">
                  <strong>{t("plan.rockBottom")}:</strong> {t("plan.rockBottomHelp", { depth: n(depthM), litres: plan.rockBottomL, shared: n(plan.sharedRmvLMin, 0), rate: ASCENT_RATE_M_MIN })}{" "}
                <strong>{t("plan.turn")}:</strong> {t("plan.turnHelp")}
                </span>
              </section>

              <section className="card metric-card" aria-labelledby="oxygen-h">
                <h3 id="oxygen-h">{t("plan.oxygen")}</h3>
                <div className="kv">
                  <span>{t("plan.ppo2", { depth: n(depthM) })}</span>
                  <strong className={shown.includes("ppo2Unsafe") ? "critical" : shown.includes("ppo2High") ? "warn" : ""}>{n(plan.ppo2, 2)}</strong>
                </div>
                <div className="kv">
                  <span>{t("plan.mod")}</span>
                  <strong>{t("plan.modValue", { mod14: n(plan.mod14M, 0), mod16: n(plan.mod16M, 0) })}</strong>
                </div>
                <div className="kv">
                  <span>{t("plan.end")}</span>
                  <strong>{n(plan.endM, 0)} m</strong>
                </div>
              </section>
            </>
          ) : (
            <div className="notice">{t(outside.length || (!mix && gas.trim()) ? "plan.fixFields" : "plan.fillIn")}</div>
          )}
        </div>
      </div>

      {plan && mix && depthM && tankL && startBar && rmv && (
        <SecondDive
          first={{ depthM, tankL, startBar, rmvLMin: rmv, o2: mix.o2, he: mix.he }}
          firstGas={gas}
          nextDepthM={next && tripDives[1]?.date === next.date ? (tripDives[1].maxDepthM ?? undefined) : undefined}
        />
      )}

      {prep.notes.length > 0 && (
        <section className="card stack" aria-labelledby="from-log-h">
          <h2 id="from-log-h" style={{ margin: 0 }}>
            {t("plan.fromLog")}
          </h2>
          <ul style={{ margin: 0, paddingLeft: "1.2rem" }}>
            {prep.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </section>
      )}

      <section className="card stack" aria-labelledby="checklist-h">
        <div className="chart-head">
          <h2 id="checklist-h" style={{ margin: 0 }}>
            {t("checklist.title")}
          </h2>
          <span className="muted">{t("checklist.progress", { done, n: checks.length })}</span>
        </div>
        {set && <span className="secondary">{t("checklist.gearIn", { set: set.name })}</span>}
        <ul className="todos">
          {checks.map((c) => (
            <li key={c.id} className={ticks.has(c.id) ? "done" : undefined}>
              <label>
                <input type="checkbox" checked={ticks.has(c.id)} onChange={() => toggle(c.id)} />
                <span>{c.text}</span>
              </label>
            </li>
          ))}
        </ul>
        <div className="row">
          <button type="button" className="button" onClick={reset} disabled={!done}>
            {t("checklist.reset")}
          </button>
        </div>
      </section>

      <p className="muted" style={{ margin: 0 }}>
        {t("plan.computerDecides")}
      </p>
    </div>
  );
}
