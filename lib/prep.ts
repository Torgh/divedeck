/**
 * Getting ready for a planned dive (a dive card of a TripDeck trip) from the diver's own log: how
 * much comparable experience there is, how recent it is, what gas the dive will take, and which
 * problems keep coming back. Numbers only; the coach turns them into advice. Not a dive planner.
 */

import { formatNumber } from "./format";
import { planGas, ppo2Figure, rmvFromLog } from "./gasPlan";
import { ambientBar, isProblem, PPO2_DECO_LIMIT, PPO2_WORK_LIMIT, RECURRING_DIVES, type Severity, SEVERITY_ORDER, STILL_DIVES, SURFACE_BAR } from "./analysis";
import { type Key, type Lang, type Params, translate } from "./i18n";
import { pyRound } from "./py";
import { analyzeRecord, chronological, type DiveRecord, effectiveDive, parseGas } from "./record";

/** A dive as TripDeck plans it; every field is optional, as on the card. */
export interface PlannedDive {
  site?: string;
  location?: string;
  maxDepthM?: number;
  /** "air", "nitrox", "trimix" (TripDeck's choices) or a mix: "EAN32", "Tx 18/45". */
  gas?: string;
  /** Dives in the outing, e.g. 2 for a two-tank boat trip. */
  dives?: number;
  /** "YYYY-MM-DD". */
  date?: string;
  /** The tank, when known: litres and start pressure (else the diver's usual, from the log). */
  tankL?: number;
  startBar?: number;
}

export type GasFamily = "air" | "nitrox" | "trimix" | "oxygen";

export interface PlannedGas {
  family: GasFamily;
  /** Fractions, when the mix is known ("EAN32"), not only its kind ("nitrox"). */
  o2: number | null;
  he: number | null;
}

/** A logged dive, as the preparation shows it. */
export interface LoggedDiveRow {
  seq: number;
  id: string;
  date: string | null;
  site: string | null;
  maxDepthM: number;
  durationMin: number;
  gases: string[];
  rmvLMin: number | null;
  maxAscentRateMMin: number | null;
  safetyStopS: number | null;
  score: number | null;
  issues: string[];
}

export interface DivePrep {
  plan: PlannedDive;
  gas: PlannedGas | null;
  /** Everything below counts the dives logged before the day of the planned dive (undated ones too). */
  experience: {
    dives: number;
    deepestM: number | null;
    /** Dives that went at least as deep as planned, less 3 m. */
    divesNearPlannedDepth: number;
    deeperThanEver: boolean;
    /** Dives on the same kind of gas (air, nitrox, trimix, oxygen). */
    divesWithThisGas: number;
    divesWithDeco: number;
    lastDive: { seq: number; date: string | null; site: string | null } | null;
    /** Days from the last logged dive to the planned date (or today). */
    daysSinceLastDive: number | null;
    divesInLast12Months: number;
  };
  /** Logged dives at a site of the same name. */
  atThisSite: LoggedDiveRow[];
  /** Up to 5: this site first, then the closest in depth, newest first. */
  comparable: LoggedDiveRow[];
  gasPlan: {
    /** Median surface RMV of the last 10 dives that have one. */
    rmvLMin: number | null;
    rmvDives: number;
    /** Litres a minute at the planned maximum depth, at that RMV. */
    consumptionAtMaxDepthLMin: number | null;
    ppo2AtMaxDepth: number | null;
    /** Maximum operating depth of the mix at ppO2 1.4 bar. */
    modM: number | null;
    /** The tank the plan below uses, and where it comes from: what was planned (usualTank), or the latest logged dive's. */
    tankL: number | null;
    startBar: number | null;
    tankFrom: "plan" | "log" | null;
    /** Rock bottom and the turn pressure by thirds at the planned depth (gasPlan.ts); null without depth, RMV or tank. */
    rockBottomBar: number | null;
    thirdsTurnBar: number | null;
    /** How long the usable gas lasts at the planned depth. */
    minutesAtDepth: number | null;
    /** The richest nitrox that stays at or under ppO2 1.4 bar at the planned depth (21–40 %). */
    bestNitroxPercent: number | null;
    /** Equivalent narcotic depth of a trimix at the planned depth (oxygen counted as narcotic). */
    endM: number | null;
  };
  /** Problems found on at least 2 of the last 10 dives. */
  recurringIssues: { title: string; severity: Severity; dives: number; of: number }[];
  /** Plain-language points worth raising, most important first. */
  notes: string[];
  /** The notes that ask for something to be sorted out before the dive (cardCheck.ts). */
  concerns: { kind: "ppo2" | "deeper" | "refresher" | "mix" | "gas"; text: string }[];
}

const DAY_MS = 86_400_000;
/** Many agencies suggest a refresher after this long without diving. */
export const REFRESHER_DAYS = 180;
/** Air below this depth: narcosis is worth a word. */
const NARCOSIS_DEPTH_M = 30;
const NEAR_DEPTH_M = 3;

/** "Blue Hole, Dahab" and "blue hole" are the same site; accents and punctuation don't count. */
export function normalizeSite(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function sameSite(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const [x, y] = [normalizeSite(a), normalizeSite(b)];
  if (!x || !y) return false;
  if (x === y) return true;
  // "Blue Hole" matches "Blue Hole Dahab"; short names must match whole.
  const [short, long] = x.length < y.length ? [x, y] : [y, x];
  return short.length >= 4 && ` ${long} `.includes(` ${short} `);
}

export function plannedGas(text: string | undefined): PlannedGas | null {
  const t = text?.trim().toLowerCase();
  if (!t) return null;
  if (t === "nitrox" || t === "ean" || t === "eanx") return { family: "nitrox", o2: null, he: null };
  if (t === "trimix" || t === "tx") return { family: "trimix", o2: null, he: null };
  const mix = parseGas(t);
  if (!mix) return null;
  const family: GasFamily = mix.he > 0 ? "trimix" : mix.o2 >= 0.99 ? "oxygen" : mix.o2 > 0.22 ? "nitrox" : "air";
  return { family, o2: mix.o2, he: mix.he };
}

/** The family of a gas label written by gasLabel(): "Air", "EAN32", "Tx 18/45", "Oxygen". */
function familyOfLabel(label: string): GasFamily | null {
  if (/^air$/i.test(label)) return "air";
  if (/^ean/i.test(label)) return "nitrox";
  if (/^tx|^trimix|^heliox/i.test(label)) return "trimix";
  if (/^oxygen$/i.test(label)) return "oxygen";
  return null;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const isDate = (text: string | undefined): text is string => !!text && /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text));
const dateOf = (start: string | null) => (start ? start.slice(0, 10) : null);

function daysBetween(from: string, to: string): number | null {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Number.isNaN(a) || Number.isNaN(b) ? null : Math.round((b - a) / DAY_MS);
}

/** The note on the problems that keep coming back (the same for every dive of a trip). */
export function recurringNote(recurring: DivePrep["recurringIssues"], lang: Lang = "en"): string {
  const issues = recurring.map((r) => translate(lang, "prep.recurringIssue", { title: r.title, count: r.dives, n: r.of })).join("; ");
  return translate(lang, "prep.recurring", { issues });
}

/**
 * What the diver brings to a planned dive; texts in `lang` (English for the MCP server). `gasNote: false`
 * leaves the gas plan out of the notes, for a caller that shows its own.
 */
export function prepareDive(records: DiveRecord[], plan: PlannedDive, today = new Date(), lang: Lang = "en", { gasNote = true }: { gasNote?: boolean } = {}): DivePrep {
  const t = (key: Key, params?: Params) => translate(lang, key, params);
  const on = isDate(plan.date) ? plan.date : today.toISOString().slice(0, 10);
  // What the diver had done before the day of the dive, also when the plan is read after the trip.
  const all = chronological(records).map((record, i) => {
    const dive = effectiveDive(record);
    const { metrics, findings } = analyzeRecord(record, lang);
    const row: LoggedDiveRow = {
      seq: i + 1,
      id: record.id,
      date: dateOf(dive.start),
      site: dive.site,
      maxDepthM: metrics.maxDepthM,
      durationMin: metrics.durationMin,
      gases: metrics.gases,
      rmvLMin: metrics.rmvLMin,
      maxAscentRateMMin: metrics.maxAscentRateMMin,
      safetyStopS: metrics.safetyStopS,
      score: metrics.score,
      issues: findings.filter(isProblem).map((f) => f.title),
    };
    return { row, metrics, findings, leftOut: !!record.details.leaveOut };
  });
  const log = all.filter((d) => d.row.date === null || d.row.date < on);

  const depth = plan.maxDepthM && plan.maxDepthM > 0 ? plan.maxDepthM : null;
  const gas = plannedGas(plan.gas);

  const deepest = log.length ? Math.max(...log.map((d) => d.metrics.maxDepthM)) : null;
  const last = log.at(-1);
  const lastDate = last?.row.date ?? null;
  const daysSince = lastDate ? daysBetween(lastDate, on) : null;
  const yearAgo = new Date(Date.parse(`${on}T00:00:00Z`) - 365 * DAY_MS).toISOString().slice(0, 10);

  const atSite = plan.site ? log.filter((d) => sameSite(d.row.site, plan.site)) : [];
  const atSiteIds = new Set(atSite.map((d) => d.row.id));
  const comparable = [...log]
    .sort(
      (a, b) =>
        Number(atSiteIds.has(b.row.id)) - Number(atSiteIds.has(a.row.id)) ||
        (depth === null ? 0 : Math.abs(a.metrics.maxDepthM - depth) - Math.abs(b.metrics.maxDepthM - depth)) ||
        b.row.seq - a.row.seq,
    )
    .slice(0, 5);

  const { rmv, dives: rmvDives } = rmvFromLog(log.map((d) => ({ leftOut: d.leftOut, maxDepthM: d.metrics.maxDepthM, rmvLMin: d.metrics.rmvLMin, bottomRmvLMin: d.metrics.bottomRmvLMin })));
  const bar = depth === null ? null : ambientBar(depth);
  const rawPpo2 = bar !== null && gas?.o2 != null ? gas.o2 * bar : null;
  const ppo2 = rawPpo2 === null ? null : ppo2Figure(rawPpo2);
  const mod = gas?.o2 ? pyRound((PPO2_WORK_LIMIT / gas.o2 - 1) * 10, 1) : null;
  const bestNitrox = bar === null ? null : Math.min(40, Math.floor((PPO2_WORK_LIMIT / bar) * 100));
  const end = bar !== null && gas?.he ? pyRound(Math.max(0, (bar * (1 - gas.he) - 1) * 10), 1) : null;

  // The tank: the plan's, else the latest logged one; the start pressure the diver usually fills to.
  const tanks = log.flatMap((d) => {
    const tank = effectiveDive(records.find((r) => r.id === d.row.id)!).tanks[0];
    return tank?.volumeL ? [{ volumeL: tank.volumeL, startBar: tank.startBar }] : [];
  });
  const tankL = plan.tankL ?? tanks.at(-1)?.volumeL ?? null;
  const tankFrom = plan.tankL ? "plan" : tankL !== null ? "log" : null;
  const startBar = plan.startBar ?? median(tanks.slice(-10).flatMap((x) => (x.startBar ? [x.startBar] : []))) ?? (tankL !== null ? 200 : null);
  const gasPlan = depth !== null && rmv !== null && tankL !== null && startBar !== null ? planGas({ depthM: depth, tankL, startBar, rmvLMin: rmv, o2: gas?.o2 ?? undefined, he: gas?.he ?? undefined }) : null;

  const recent = log.slice(-RECURRING_DIVES);
  const counts = new Map<string, { severity: Severity; dives: number }>();
  for (const d of recent) {
    for (const f of d.findings) {
      if (!isProblem(f)) continue;
      const seen = counts.get(f.title);
      counts.set(f.title, { severity: seen?.severity ?? f.severity, dives: (seen?.dives ?? 0) + 1 });
    }
  }
  const still = new Set(recent.slice(-STILL_DIVES).flatMap((d) => d.findings.map((f) => f.title)));
  const recurring = [...counts.entries()]
    .filter(([title, c]) => c.dives >= 2 && still.has(title))
    .map(([title, c]) => ({ title, severity: c.severity, dives: c.dives, of: recent.length }))
    .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.dives - a.dives);

  const withGas = gas ? log.filter((d) => d.metrics.gases.some((g) => familyOfLabel(g) === gas.family)).length : 0;
  const nearDepth = depth === null ? 0 : log.filter((d) => d.metrics.maxDepthM >= depth - NEAR_DEPTH_M).length;

  const notes: string[] = [];
  const concerns: DivePrep["concerns"] = [];
  const concern = (kind: DivePrep["concerns"][number]["kind"], text: string) => {
    concerns.push({ kind, text });
    notes.push(text);
  };
  const n = (x: number) => formatNumber(x, 3, "", lang);
  const family = gas ? t(`prep.gas.${gas.family}`) : "";
  if (!log.length) notes.push(t("prep.emptyLog"));
  if (!gasNote) {
    // The caller shows its own oxygen and narcosis warnings with its gas plan.
  } else if (rawPpo2 !== null && rawPpo2 > PPO2_DECO_LIMIT)
    concern("ppo2", t("prep.ppo2Unsafe", { ppo2: n(ppo2!), depth: n(depth!), limit: n(PPO2_DECO_LIMIT), mod: n(mod!), work: n(PPO2_WORK_LIMIT) }));
  else if (rawPpo2 !== null && rawPpo2 > PPO2_WORK_LIMIT) concern("ppo2", t("prep.ppo2High", { ppo2: n(ppo2!), depth: n(depth!), limit: n(PPO2_WORK_LIMIT), mod: n(mod!) }));
  if (depth !== null && deepest !== null && depth > deepest) concern("deeper", t("prep.deeper", { depth: n(depth), deepest: n(deepest) }));
  if (daysSince !== null && daysSince > REFRESHER_DAYS) concern("refresher", t("prep.refresher", { n: daysSince }));
  if (gas && gas.o2 === null)
    concern(
      "mix",
      gas.family === "nitrox" && bestNitrox !== null
        ? t("prep.mixUnknownNitrox", { gas: family, best: bestNitrox, depth: n(depth!) })
        : t("prep.mixUnknown", { gas: family }),
    );
  if (gas && log.length && withGas === 0) notes.push(t("prep.noDivesOnGas", { gas: family }));
  if (gasNote && gas?.family === "air" && depth !== null && depth > NARCOSIS_DEPTH_M) notes.push(t("prep.airNarcosis", { depth: n(depth), end: n(pyRound(depth, 1)) }));
  if (gasNote && end !== null && end > NARCOSIS_DEPTH_M) notes.push(t("prep.endNarcosis", { end: n(end), depth: n(depth!) }));
  if (log.length && rmv === null) notes.push(t("prep.noRmv"));
  if (!gasNote) {
    // The caller shows its own gas plan.
  } else if (gasPlan?.notEnoughGas) concern("gas", t("prep.notEnoughGas", { start: startBar!, rb: gasPlan.rockBottomBar, depth: n(depth!) }));
  else if (gasPlan) notes.push(t("prep.turnAt", { turn: gasPlan.thirdsTurnBar, rb: gasPlan.rockBottomBar, tank: n(tankL!), start: startBar!, rmv: n(pyRound(rmv!, 1)) }));
  if ((plan.dives ?? 1) >= 2) notes.push(t("prep.twoDives", { n: plan.dives! }));
  if (recurring.length) notes.push(recurringNote(recurring, lang));
  if (plan.site && log.length && !atSite.length) notes.push(t("prep.firstAtSite", { site: plan.site }));

  return {
    plan,
    gas,
    experience: {
      dives: log.length,
      deepestM: deepest,
      divesNearPlannedDepth: nearDepth,
      deeperThanEver: depth !== null && deepest !== null && depth > deepest,
      divesWithThisGas: withGas,
      divesWithDeco: log.filter((d) => d.metrics.hadDeco).length,
      lastDive: last ? { seq: last.row.seq, date: lastDate, site: last.row.site } : null,
      daysSinceLastDive: daysSince,
      divesInLast12Months: log.filter((d) => d.row.date !== null && d.row.date > yearAgo).length,
    },
    atThisSite: atSite.map((d) => d.row),
    comparable: comparable.map((d) => d.row),
    gasPlan: {
      rmvLMin: rmv === null ? null : pyRound(rmv, 1),
      rmvDives,
      consumptionAtMaxDepthLMin: rmv !== null && bar !== null ? pyRound((rmv * bar) / SURFACE_BAR, 1) : null,
      ppo2AtMaxDepth: ppo2,
      modM: mod,
      bestNitroxPercent: bestNitrox === null ? null : Math.max(21, bestNitrox),
      endM: end,
      tankL,
      startBar: tankL === null ? null : startBar,
      tankFrom,
      rockBottomBar: gasPlan?.rockBottomBar ?? null,
      thirdsTurnBar: gasPlan?.thirdsTurnBar ?? null,
      minutesAtDepth: gasPlan ? pyRound(gasPlan.minutesAtDepth, 0) : null,
    },
    recurringIssues: recurring,
    notes,
    concerns,
  };
}
