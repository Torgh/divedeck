import { useState } from "react";
import { formatNumber } from "@/lib/format";
import type { GasPlan } from "@/lib/gasPlan";
import { useLang, useT } from "@/lib/i18n/useLang";
import { parseGas } from "@/lib/record";
import { type PlannedDive, planSecondDive, type SecondDiveProblem } from "@/lib/twoDives";

type Field = "firstMin" | "interval" | "depth" | "minutes" | "start";
const RANGE: Record<Field, [number, number]> = { firstMin: [1, 300], interval: [0, 1440], depth: [1, 150], minutes: [1, 300], start: [20, 300] };
/** Problems that mean "don't dive this plan"; the others are cautions. */
const STOP = new Set<SecondDiveProblem | GasPlan["problems"][number]>(["ppo2Unsafe", "notEnoughGas", "noBottomTime", "cnsUnsafe", "gasTooShort"]);

const num = (text: string) => (text.trim() ? Number(text.trim().replace(",", ".")) : Number.NaN);

/** Two dives in a day: the second one's gas and the oxygen of both, after the first dive planned above. */
export function SecondDive({ first, firstGas, nextDepthM }: { first: Omit<PlannedDive, "minutes">; firstGas: string; nextDepthM?: number }) {
  const t = useT();
  const lang = useLang();
  const n = (x: number, digits = 0) => formatNumber(x, digits, "", lang);
  const [typed, setTyped] = useState<Partial<Record<Field, string>>>({});
  const [ownGas, setOwnGas] = useState<string | null>(null);
  // Until the diver types their own: the trip's next dive that day, or one no deeper than the first.
  const values: Record<Field, string> = {
    firstMin: "40",
    interval: "60",
    depth: String(nextDepthM ?? Math.min(first.depthM, 18)),
    minutes: "40",
    start: String(first.startBar),
    ...typed,
  };
  const gas = ownGas ?? firstGas;
  const mix = parseGas(gas);
  const bad = (Object.keys(RANGE) as Field[]).filter((f) => !(num(values[f]) >= RANGE[f][0] && num(values[f]) <= RANGE[f][1]));
  const plan =
    !bad.length && mix
      ? planSecondDive({ ...first, minutes: num(values.firstMin) }, num(values.interval), {
          ...first,
          o2: mix.o2,
          he: mix.he,
          depthM: num(values.depth),
          startBar: num(values.start),
          minutes: num(values.minutes),
        })
      : null;
  const problems = plan ? [...plan.gas.problems, ...plan.problems] : [];
  const stop = problems.some((p) => STOP.has(p));

  const input = (f: Field) => (
    <label className="short">
      {t(`second.${f}`)}
      <input
        value={values[f]}
        onChange={(e) => setTyped({ ...typed, [f]: e.target.value })}
        inputMode="decimal"
        {...(bad.includes(f) ? { "aria-invalid": true, "aria-describedby": `second-bad-${f}` } : {})}
      />
    </label>
  );

  return (
    <details className="card fold-card">
      <summary>
        <h2>{t("second.title")}</h2>
      </summary>
      <div className="stack">
        <p className="secondary" style={{ margin: 0 }}>
          {t("second.help")}
        </p>
        <div className="form">
          {input("firstMin")}
          {input("interval")}
          {input("depth")}
          {input("minutes")}
          <label className="short">
            {t("plan.gas")}
            <input value={gas} onChange={(e) => setOwnGas(e.target.value)} placeholder="air, EAN32" />
          </label>
          {input("start")}
          {bad.map((f) => (
            <p key={f} id={`second-bad-${f}`} className="wide error" role="alert">
              {t("plan.outside", { field: t(`second.${f}`), min: RANGE[f][0], max: RANGE[f][1] })}
            </p>
          ))}
          {!mix && <p className="wide error">{t("plan.badGas")}</p>}
        </div>
        {plan && (
          <div className={`second-result ${stop ? "stop" : problems.length ? "warn" : ""}`} aria-live="polite">
            <div className="kv">
              <span>{t("plan.rockBottom")}</span>
              <strong>{plan.gas.rockBottomBar} bar</strong>
            </div>
            <div className="kv">
              <span>{t("plan.turn")}</span>
              <strong>{plan.gas.thirdsTurnBar} bar</strong>
            </div>
            <div className="kv">
              <span>{t("plan.gasLasts")}</span>
              <strong>{t("plan.gasLastsValue", { min: plan.gas.minutesAtDepth })}</strong>
            </div>
            <div className="kv">
              <span>{t("second.cns")}</span>
              <strong>{t("second.cnsValue", { first: n(plan.cnsAfterFirst), start: n(plan.cnsAtStart), end: n(plan.cnsAfterSecond) })}</strong>
            </div>
            {problems.length > 0 && (
              <ul className="plan-problems">
                {problems.map((p) => (
                  <li key={p} className={STOP.has(p) ? "stop" : undefined}>
                    {p === "deeper" || p === "shortInterval" || p === "gasTooShort" || p === "cnsHigh" || p === "cnsUnsafe"
                      ? t(`second.problem.${p}`, { min: plan.gas.minutesAtDepth, cns: n(Math.max(plan.cnsAfterFirst, plan.cnsAfterSecond)) })
                      : t(`plan.problem.${p}`, { ppo2: n(plan.gas.ppo2, 2), depth: n(num(values.depth), 1), start: values.start, rb: plan.gas.rockBottomBar, end: n(plan.gas.endM) })}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <p className="muted" style={{ margin: 0 }}>
          {t("second.computer")}
        </p>
      </div>
    </details>
  );
}
