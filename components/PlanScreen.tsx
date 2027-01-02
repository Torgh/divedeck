"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useKeptFields } from "@/components/kept";
import { type SecondFields, SecondDive } from "@/components/SecondDive";
import { useUnits } from "@/components/Units";
import { pastLimit } from "@/lib/certs";
import { ASCENT_RATE_M_MIN, type GasPlan, planGas, rmvFromLog } from "@/lib/gasPlan";
import { type Dive, gasLabel } from "@/lib/dive";
import { formatDate, formatNumber } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/useLang";
import type { Kit } from "@/lib/kit";
import { NAMED_TANKS, type Quantity, readNumber, readTankL, toField, toMetric } from "@/lib/measure";
import { localNow } from "@/lib/onTrip";
import { type TripPlan, type UpcomingTripDive, upcomingTripDives } from "@/lib/trip";
import { localDay } from "@/lib/tripViews";
import { planWater } from "@/lib/planWater";
import { prepareDive } from "@/lib/prep";
import { analyzeRecord, chronological, type DiveRecord, effectiveDive, parseGas } from "@/lib/record";
import { divedToday } from "@/lib/twoDives";
import { tripSet } from "@/lib/beforeTrip";
import { gasText } from "@/lib/gasText";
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

/** What each number can sensibly be: outside it there is no plan, and the field says why. */
const RANGE = { depth: [1, 150], tank: [1, 60], start: [20, 300], rmv: [5, 100] } as const;
const QUANTITY = { depth: "depth", start: "pressure", rmv: "flow" } as const satisfies Partial<Record<keyof typeof RANGE, Quantity>>;

interface Fields {
  site: string;
  depth: string;
  gas: string;
  setId: string;
  tank: string;
  start: string;
  rmv: string;
  useBottom: boolean;
}

interface Props {
  records: DiveRecord[];
  kit: Kit;
  now: Date;
  trips?: TripPlan[];
}

/** Problems that mean "don't dive this plan"; the others are cautions. */
const STOP = new Set<GasPlan["problems"][number]>(["ppo2Unsafe", "notEnoughGas", "noBottomTime"]);

/** The gas of the last dive, as the gas field takes it; air when the log doesn't say. */
function lastGas(dive: Dive | undefined): string {
  const mix = dive && (dive.gasMixes[dive.tanks[0]?.mixId ?? ""] ?? Object.values(dive.gasMixes)[0]);
  return mix ? gasLabel(mix) : "Air";
}

/** The tanks an imperial diver knows by name, offered in the tank field. */
export function TankNames({ id }: { id: string }) {
  return (
    <datalist id={id}>
      {Object.entries(NAMED_TANKS).map(([name, litres]) => (
        <option key={name} value={name}>{`${litres} L`}</option>
      ))}
    </datalist>
  );
}

/** Plan the next dive, on the phone or the PC: gas (rock bottom, turn, MOD), what the log says, and a checklist. */
export function PlanScreen(props: Props) {
  const { system } = useUnits();
  // The fields hold numbers in the diver's units: others start them again, with what was typed converted.
  return <Plan key={system} {...props} />;
}

function Plan({ records, kit, now, trips = [] }: Props) {
  const t = useT();
  const { system, show, unit } = useUnits();
  const lang = useLang();
  const log = useMemo(() => chronological(records).map((r) => ({ record: r, dive: effectiveDive(r), metrics: analyzeRecord(r).metrics })), [records]);
  const fromLog = rmvFromLog(log.map((d) => ({ leftOut: !!d.record.details.leaveOut, maxDepthM: d.metrics.maxDepthM, rmvLMin: d.metrics.rmvLMin, bottomRmvLMin: d.metrics.bottomRmvLMin })));
  const rmvLog = fromLog.rmv;
  const bottomLog = fromLog.bottom;
  const last = log.at(-1);
  const sites = [...new Set(log.flatMap((d) => (d.dive.site ? [d.dive.site] : [])))];

  // A trip coming up gives the next dive to plan; without one, the last dive logged.
  const tripDives = useMemo(() => upcomingTripDives(trips, localDay(now)), [trips, now]);
  const next = tripDives.at(0);
  const manyTrips = new Set(tripDives.map((d) => d.tripId)).size > 1;
  // The same tank as in the gas plans of the trips' dives.
  const setOf = (d: UpcomingTripDive) => tripSet(kit, records, trips.find((trip) => trip.id === d.tripId)!)?.id;
  const usual = usualTank(records, kit, next && setOf(next));
  const defaults: Fields = {
    site: (next ? next.site : last?.dive.site) ?? "",
    depth: toField("depth", next?.maxDepthM ?? (last ? Math.round(last.metrics.maxDepthM) : 18), system),
    gas: gasText(next ? (next.gas && parseGas(next.gas) ? next.gas : "Air") : lastGas(last?.dive), t),
    setId: usual.setId ?? "",
    tank: String(usual.tankL ?? 12),
    // A round number to read on the gauge: 2900 psi, not 2901.
    start: system === "metric" ? String(usual.startBar) : String(Math.round(Number(toField("pressure", usual.startBar, system)) / 100) * 100),
    rmv: rmvLog !== null ? toField("flow", rmvLog, system) : "",
    useBottom: false,
  };
  // What the diver typed stays over those for a day: looking something up on another page doesn't lose it.
  const [typedFields, change, clearFields] = useKeptFields<Fields>("divedeck-plan", system, QUANTITY);
  const [second, changeSecond, clearSecond] = useKeptFields<SecondFields>("divedeck-plan-second", system, { depth: "depth", start: "pressure" });
  const { site, depth, gas, setId, tank, start, rmv: rmvText, useBottom } = { ...defaults, ...typedFields };
  const anyTyped = Object.keys(typedFields).length + Object.keys(second).length > 0;
  // The trip the planned dive is on: its water and gear count, not what the set is usually dived in.
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const onTrip = tripDives.find((d) => same(d.site ?? "", site)) ?? null;
  const pick = (d: UpcomingTripDive) => {
    // Another trip, another set; within one, a set changed here stays.
    const gear = d.tripId === onTrip?.tripId ? null : usualTank(records, kit, setOf(d));
    change({
      ...(d.site ? { site: d.site } : {}),
      ...(d.maxDepthM ? { depth: toField("depth", d.maxDepthM, system) } : {}),
      ...(d.gas && parseGas(d.gas) ? { gas: gasText(d.gas, t) } : {}),
      ...(gear ? { setId: gear.setId ?? "", ...(gear.tankL ? { tank: String(gear.tankL) } : {}) } : {}),
    });
  };
  const set = kit.sets.find((s) => s.id === setId) ?? null;
  const metric = (field: keyof typeof QUANTITY, text: string) => {
    const typed = readNumber(text);
    return typed === null ? null : toMetric(QUANTITY[field], typed, system);
  };
  const rmv = useBottom && bottomLog !== null ? bottomLog : metric("rmv", rmvText);
  const today = divedToday(records, localNow(now));

  const mix = parseGas(gas);
  const depthM = metric("depth", depth);
  const tankL = readTankL(tank);
  const startBar = metric("start", start);
  const past = depthM ? pastLimit(depthM, kit.certs ?? []) : null;
  const typed: [keyof typeof RANGE, string, number | null][] = [
    ["depth", depth, depthM],
    ["tank", tank, tankL],
    ["start", start, startBar],
    ["rmv", useBottom ? "" : rmvText, rmv],
  ];
  const outside = typed.filter(([field, text, x]) => text.trim() && (x === null || x < RANGE[field][0] || x > RANGE[field][1])).map(([field]) => field);
  // "30", or "98" in feet: the ends of a range as the field takes them.
  const end = (field: keyof typeof RANGE, i: 0 | 1) => (field === "tank" ? String(RANGE.tank[i]) : toField(QUANTITY[field], RANGE[field][i], system));
  const invalid = (field: keyof typeof RANGE) => (outside.includes(field) ? { "aria-invalid": true, "aria-describedby": `plan-bad-${field}` } : {});
  const plan = !outside.length && mix && depthM && tankL && startBar && rmv ? planGas({ depthM, tankL, startBar, rmvLMin: rmv, o2: mix.o2, he: mix.he }) : null;
  // The gas is worked out above from the fields here: a second plan from the log's last tank would contradict it.
  // The React Compiler keeps these from being worked out again on every keystroke elsewhere.
  const prep = prepareDive(records, { site: site.trim() || undefined, maxDepthM: outside.includes("depth") ? undefined : (depthM ?? undefined), gas }, now, lang, { gasNote: false });
  const { water, from: waterFrom } = planWater(kit, set, site, onTrip);
  const estimate = set ? estimateWeighting(kit, records, set, water, undefined, null, lang) : null;
  const [ticks, toggle, reset] = useTicks();
  const n = (x: number, digits = 1) => formatNumber(x, digits, "", lang);
  // Beside the numbers they are about, and not again under "From your log".
  const shown = plan ? plan.problems : [];
  const stop = shown.some((p) => STOP.has(p));
  const amount = (quantity: Quantity, x: number) => toField(quantity, x, system);
  const gasName = mix ? gasText(gasLabel({ id: "", name: "", ...mix }), t) : gas;

  const checks: { id: string; text: string }[] = [
    ...(set ? kit.items.filter((i) => set.itemIds.includes(i.id)).map((i) => ({ id: `item:${i.id}`, text: i.name })) : []),
    ...(estimate?.leadKg !== null && estimate?.leadKg !== undefined ? [{ id: "lead", text: t("checklist.lead", { kg: show("weight", estimate.leadKg), water: t(`water.long.${water}`) }) }] : []),
    { id: "gas", text: t("checklist.gasSet", { gas: gasName }) },
    { id: "pressure", text: t("checklist.pressure", { bar: show("pressure", startBar ?? 200) }) },
    ...(plan ? [{ id: "plan", text: t("checklist.plan", { rb: show("pressure", plan.rockBottomBar), turn: show("pressure", plan.thirdsTurnBar) }) }] : []),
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
      {anyTyped && (
        <div className="row">
          <span className="muted">{t("plan.keptFrom")}</span>
          <button
            type="button"
            className="button small"
            onClick={() => {
              clearFields();
              clearSecond();
            }}
          >
            {t("plan.startAfresh")}
          </button>
        </div>
      )}

      {tripDives.length > 0 && (
        <div className="trip-dives" role="group" aria-label={t("plan.fromTrip")}>
          <span className="muted">{t("plan.fromTrip")}</span>
          {tripDives.map((d) => (
            <button
              key={`${d.tripId}:${d.itemId}`}
              type="button"
              className="button small"
              aria-pressed={(d.site ?? site) === site && (!d.maxDepthM || toField("depth", d.maxDepthM, system) === depth)}
              onClick={() => pick(d)}
            >
              {[manyTrips ? d.trip : null, formatDate(d.date, false, lang), d.site, d.maxDepthM ? show("depth", d.maxDepthM) : null].filter(Boolean).join(" · ")}
            </button>
          ))}
        </div>
      )}

      <div className="plan-grid">
        {/* The answer first, large: on a phone it stays in sight while the fields change. */}
        {plan && (
          <section className={`card plan-result ${stop ? "stop" : shown.length || past ? "warn" : ""}`} aria-label={t("plan.gasPlan")} aria-live="polite">
            <div>
              <span className="label">{t("plan.rockBottom")}</span>
              <strong>
                {amount("pressure", plan.rockBottomBar)} <small>{unit("pressure")}</small>
              </strong>
            </div>
            <div>
              <span className="label">{t("plan.turn")}</span>
              <strong>
                {amount("pressure", plan.thirdsTurnBar)} <small>{unit("pressure")}</small>
              </strong>
            </div>
            {(shown.length > 0 || past) && (
              <ul className="plan-problems">
                {past && (
                  <li>
                    {t("dive.pastCert", { depth: show("depth", depthM), limit: show("depth", past.maxDepthM), card: [past.cert.agency, past.cert.name || t(`certs.${past.cert.level}`)].filter(Boolean).join(" ") })}
                  </li>
                )}
                {shown.map((p) => (
                  <li key={p} className={STOP.has(p) ? "stop" : undefined}>
                    {t(`plan.problem.${p}`, { ppo2: n(plan.ppo2, 3), depth: show("depth", depthM), start: show("pressure", startBar), rb: show("pressure", plan.rockBottomBar), end: show("depth", plan.endM, 0) })}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <form className="form card" onSubmit={(e) => e.preventDefault()}>
          <label className="wide">
            {t("plan.site")}
            <input value={site} onChange={(e) => change({ site: e.target.value })} list="plan-sites" />
            <datalist id="plan-sites">
              {sites.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </label>
          <label className="short">
            {t("plan.depth", { unit: unit("depth") })}
            <input value={depth} onChange={(e) => change({ depth: e.target.value })} inputMode="decimal" {...invalid("depth")} />
          </label>
          <label className="short">
            {t("plan.gas")}
            <input value={gas} onChange={(e) => change({ gas: e.target.value })} placeholder="air, EAN32" />
          </label>
          <label>
            {t("plan.set")}
            <select
              value={setId}
              onChange={(e) => {
                const v = setTankL(kit, e.target.value);
                change({ setId: e.target.value, ...(v ? { tank: String(v) } : {}) });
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
            <input
              value={tank}
              onChange={(e) => change({ tank: e.target.value })}
              list="tank-names"
              inputMode={system === "metric" ? "decimal" : undefined}
              title={t("plan.tankHint", { names: Object.keys(NAMED_TANKS).join(", ") })}
              {...invalid("tank")}
            />
            {system === "imperial" && <TankNames id="tank-names" />}
          </label>
          <label className="short">
            {t("plan.start", { unit: unit("pressure") })}
            <input value={start} onChange={(e) => change({ start: e.target.value })} inputMode="numeric" {...invalid("start")} />
          </label>
          <label>
            {t("plan.rmv", { unit: unit("flow") })}
            <input value={useBottom && bottomLog !== null ? toField("flow", bottomLog, system) : rmvText} onChange={(e) => change({ rmv: e.target.value })} inputMode="decimal" disabled={useBottom} {...invalid("rmv")} />
            <span className="muted">{rmvLog !== null ? t("plan.rmvFrom", { n: fromLog.dives }) : t("plan.rmvNone")}</span>
          </label>
          {bottomLog !== null && (
            <label className="wide check">
              <input type="checkbox" checked={useBottom} onChange={(e) => change({ useBottom: e.target.checked })} /> {t("plan.useBottom", { rmv: show("flow", bottomLog) })}
            </label>
          )}
          {outside.map((field) => (
            <p key={field} id={`plan-bad-${field}`} className="wide error" role="alert">
              {t("plan.outside", { field: t(`plan.${field}`, field === "tank" ? {} : { unit: unit(QUANTITY[field]) }), min: end(field, 0), max: end(field, 1) })}
            </p>
          ))}
          {!mix && gas.trim() && <p className="wide error">{t("plan.badGas")}</p>}
          {set && waterFrom === "assumed" && (
            <p className="wide muted" style={{ margin: 0 }}>
              {onTrip ? (
                <>
                  {t("plan.waterAssumedTrip", { trip: onTrip.trip })} <Link href={`/trips/${onTrip.tripId}#packing`}>{t("plan.waterOnTrip")}</Link>
                </>
              ) : site.trim() ? (
                t("plan.waterAssumedSite", { site: site.trim() })
              ) : (
                t("plan.waterAssumed")
              )}
            </p>
          )}
          {set && waterFrom === "set" && site.trim() && (
            <p className="wide muted" style={{ margin: 0 }}>
              {t("plan.waterFromSet", { site: site.trim(), set: set.name, water: t(`water.long.${water}`) })}
            </p>
          )}
        </form>

        <div className="stack plan-more">
          {plan && depthM ? (
            <>
              <section className="card metric-card" aria-labelledby="gas-plan-h">
                <h3 id="gas-plan-h">{t("plan.gasPlan")}</h3>
                <div className="kv">
                  <span>{t("plan.atDepth", { depth: show("depth", depthM) })}</span>
                  <strong>{t("plan.atDepthValue", { lmin: show("flow", plan.atDepthLMin) })}</strong>
                </div>
                <div className="kv">
                  <span>{t("plan.gasLasts")}</span>
                  <strong>{t("plan.gasLastsValue", { min: plan.minutesAtDepth })}</strong>
                </div>
                <span className="foot">
                  <strong>{t("plan.rockBottom")}:</strong> {t("plan.rockBottomHelp", { depth: show("depth", depthM), litres: show("volume", plan.rockBottomL, 0), shared: show("flow", plan.sharedRmvLMin, 0), rate: show("speed", ASCENT_RATE_M_MIN, 0), stop: show("depth", 5, 0) })}{" "}
                <strong>{t("plan.turn")}:</strong> {t("plan.turnHelp")}
                </span>
              </section>

              <section className="card metric-card" aria-labelledby="oxygen-h">
                <h3 id="oxygen-h">{t("plan.oxygen")}</h3>
                <div className="kv">
                  <span>{t("plan.ppo2", { depth: show("depth", depthM) })}</span>
                  <strong className={shown.includes("ppo2Unsafe") ? "critical" : shown.includes("ppo2High") ? "warn" : ""}>{n(plan.ppo2, 3)}</strong>
                </div>
                <div className="kv">
                  <span>{t("plan.mod")}</span>
                  <strong>{t("plan.modValue", { mod14: show("depth", plan.mod14M, 0), mod16: show("depth", plan.mod16M, 0) })}</strong>
                </div>
                <div className="kv">
                  <span>{t("plan.end")}</span>
                  <strong>{show("depth", plan.endM, 0)}</strong>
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
          today={today}
          certs={kit.certs ?? []}
          typed={second}
          onType={changeSecond}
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
