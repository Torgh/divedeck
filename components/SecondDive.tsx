import { useUnits } from "@/components/Units";
import { type Cert, pastLimit } from "@/lib/certs";
import { formatNumber } from "@/lib/format";
import type { GasPlan } from "@/lib/gasPlan";
import { useLang, useT } from "@/lib/i18n/useLang";
import { type Quantity, readNumber, toField, toMetric } from "@/lib/measure";
import { parseGas } from "@/lib/record";
import { type DivedToday, type PlannedDive, planSecondDive, SURFACE_INTERVAL_MIN, type SecondDiveProblem } from "@/lib/twoDives";

type Field = "firstMin" | "interval" | "depth" | "minutes" | "start";
/** What the diver typed here, and which dive comes before: the one planned above, or today's in the log. */
export type SecondFields = Record<Field, string> & { gas: string; after: "plan" | "log" };
const QUANTITY: Partial<Record<Field, Quantity>> = { depth: "depth", start: "pressure" };
const RANGE: Record<Field, [number, number]> = { firstMin: [1, 300], interval: [0, 1440], depth: [1, 150], minutes: [1, 300], start: [20, 300] };
/** Problems that mean "don't dive this plan"; the others are cautions. */
const STOP = new Set<SecondDiveProblem | GasPlan["problems"][number]>(["ppo2Unsafe", "notEnoughGas", "noBottomTime", "cnsUnsafe", "gasTooShort"]);

/**
 * Two dives in a day: the second one's gas and the oxygen of both. The first is the dive planned above
 * or, on a day with dives in the log already, those: the plan above is then the next one.
 */
export function SecondDive({
  first,
  firstGas,
  nextDepthM,
  today,
  certs,
  typed,
  onType,
}: {
  first: Omit<PlannedDive, "minutes">;
  firstGas: string;
  nextDepthM?: number;
  today: DivedToday | null;
  certs: Cert[];
  typed: Partial<SecondFields>;
  onType: (fields: Partial<SecondFields>) => void;
}) {
  const t = useT();
  const lang = useLang();
  const { system, show, unit } = useUnits();
  const n = (x: number, digits = 0) => formatNumber(x, digits, "", lang);
  const logged = today && typed.after !== "plan" ? today : null;
  // Until the diver types their own: the plan above after today's dives, else the trip's next dive that day, or one no deeper than the first.
  const values: Record<Field, string> = {
    firstMin: typed.firstMin ?? "40",
    interval: typed.interval ?? String(Math.max(SURFACE_INTERVAL_MIN, logged?.sinceMin ?? 0)),
    depth: typed.depth ?? toField("depth", logged ? first.depthM : (nextDepthM ?? Math.min(first.depthM, 18)), system),
    minutes: typed.minutes ?? "40",
    start: typed.start ?? toField("pressure", first.startBar, system),
  };
  const gas = typed.gas ?? firstGas;
  const mix = parseGas(gas);
  /** Metric, whatever the diver types in; NaN when it isn't a number. */
  const num = (f: Field) => {
    const x = readNumber(values[f]) ?? Number.NaN;
    const quantity = QUANTITY[f];
    return quantity ? toMetric(quantity, x, system) : x;
  };
  const end = (f: Field, i: 0 | 1) => (QUANTITY[f] ? toField(QUANTITY[f], RANGE[f][i], system) : String(RANGE[f][i]));
  const label = (f: Field) => t(`second.${f}`, QUANTITY[f] ? { unit: unit(QUANTITY[f]) } : {});
  const asked = (Object.keys(RANGE) as Field[]).filter((f) => !(f === "firstMin" && logged));
  const bad = asked.filter((f) => !(num(f) >= RANGE[f][0] && num(f) <= RANGE[f][1]));
  const plan =
    !bad.length && mix
      ? planSecondDive(logged ?? { ...first, minutes: num("firstMin") }, num("interval"), {
          ...first,
          o2: mix.o2,
          he: mix.he,
          depthM: num("depth"),
          startBar: num("start"),
          minutes: num("minutes"),
        })
      : null;
  const past = plan ? pastLimit(num("depth"), certs) : null;
  const problems = plan ? [...plan.gas.problems, ...plan.problems] : [];
  const stop = problems.some((p) => STOP.has(p));

  const input = (f: Field) => (
    <label className="short">
      {label(f)}
      <input
        value={values[f]}
        onChange={(e) => onType({ [f]: e.target.value })}
        inputMode="decimal"
        {...(bad.includes(f) ? { "aria-invalid": true, "aria-describedby": `second-bad-${f}` } : {})}
      />
    </label>
  );

  return (
    <details className="card fold-card" open={!!today || undefined}>
      <summary>
        <h2>{t(today ? "second.titleToday" : "second.title")}</h2>
      </summary>
      <div className="stack">
        <p className="secondary" style={{ margin: 0 }}>
          {logged
            ? t("second.helpToday", { n: logged.count, depth: show("depth", logged.depthM), to: logged.end.slice(11), since: logged.sinceMin })
            : t("second.help")}
        </p>
        <div className="form">
          {today && (
            <label>
              {t("second.after")}
              <select value={logged ? "log" : "plan"} onChange={(e) => onType({ after: e.target.value as SecondFields["after"] })}>
                <option value="log">{t("second.afterLogged", { seq: today.seq, from: today.start.slice(11), to: today.end.slice(11) })}</option>
                <option value="plan">{t("second.afterPlan")}</option>
              </select>
            </label>
          )}
          {!logged && input("firstMin")}
          {input("interval")}
          {input("depth")}
          {input("minutes")}
          <label className="short">
            {t("plan.gas")}
            <input value={gas} onChange={(e) => onType({ gas: e.target.value })} placeholder="air, EAN32" />
          </label>
          {input("start")}
          {bad.map((f) => (
            <p key={f} id={`second-bad-${f}`} className="wide error" role="alert">
              {t("plan.outside", { field: label(f), min: end(f, 0), max: end(f, 1) })}
            </p>
          ))}
          {!mix && <p className="wide error">{t("plan.badGas")}</p>}
        </div>
        {plan && (
          <div className={`second-result ${stop ? "stop" : problems.length || past ? "warn" : ""}`} aria-live="polite">
            <div className="kv">
              <span>{t("plan.rockBottom")}</span>
              <strong>{show("pressure", plan.gas.rockBottomBar)}</strong>
            </div>
            <div className="kv">
              <span>{t("plan.turn")}</span>
              <strong>{show("pressure", plan.gas.thirdsTurnBar)}</strong>
            </div>
            <div className="kv">
              <span>{t("plan.gasLasts")}</span>
              <strong>{t("plan.gasLastsValue", { min: plan.gas.minutesAtDepth })}</strong>
            </div>
            <div className="kv">
              <span>{t("second.cns")}</span>
              <strong>{t("second.cnsValue", { first: n(plan.cnsAfterFirst), start: n(plan.cnsAtStart), end: n(plan.cnsAfterSecond) })}</strong>
            </div>
            {(problems.length > 0 || past) && (
              <ul className="plan-problems">
                {past && (
                  <li>
                    {t("dive.pastCert", { depth: show("depth", num("depth")), limit: show("depth", past.maxDepthM), card: [past.cert.agency, past.cert.name || t(`certs.${past.cert.level}`)].filter(Boolean).join(" ") })}
                  </li>
                )}
                {problems.map((p) => (
                  <li key={p} className={STOP.has(p) ? "stop" : undefined}>
                    {p === "deeper" || p === "shortInterval" || p === "gasTooShort" || p === "cnsHigh" || p === "cnsUnsafe"
                      ? t(`second.problem.${p}`, { min: plan.gas.minutesAtDepth, cns: n(Math.max(plan.cnsAfterFirst, plan.cnsAfterSecond)) })
                      : t(`plan.problem.${p}`, { ppo2: n(plan.gas.ppo2, 3), depth: show("depth", num("depth")), start: show("pressure", num("start")), rb: show("pressure", plan.gas.rockBottomBar), end: show("depth", plan.gas.endM, 0) })}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <p className="muted" style={{ margin: 0 }}>
          {t(logged ? "second.computerToday" : "second.computer")}
        </p>
      </div>
    </details>
  );
}
