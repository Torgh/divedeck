/**
 * What the Trips pages show: the saved TripDeck trips, and one trip's dive cards with the coach's
 * preparation, the numbers behind it (computed now, from the log as it is) and the logged dives.
 */

import { bagItems, type BagItem, type TripEmergency } from "./beforeTrip";
import { type CardCheck, cardState, type CardState, checkCard, isReady, isToCheck, type PlanChange, planChanges } from "./cardCheck";
import type { Lang } from "./i18n";
import { emptyKit, type Kit } from "./kit";
import { type DivePrep, prepareDive, recurringNote } from "./prep";
import { analyzeRecord, chronological, cleanLife, type DiveRecord, effectiveDive } from "./record";
import { type SavedText, siteForCard, type TripDive, type TripFlight, type TripPlan, type TripShop, type TripSite, type TripTodo } from "./trip";
import { tripSet } from "./beforeTrip";
import { withUsualTank } from "./usualTank";
import { wishesForTrip } from "./wishes";
import { type PeriodSummary, periodSummary } from "./yearSummary";

/** Upcoming, under way (today is between its first and last day), past, or without dates. */
export type TripWhen = "upcoming" | "now" | "past" | "undated";

export interface TripRow {
  id: string;
  name: string;
  destination: string | null;
  startDate: string | null;
  endDate: string | null;
  when: TripWhen;
  /** Days until the trip starts; negative once it has. */
  daysUntil: number | null;
  cards: number;
  /** Days with at least one dive card. */
  diveDays: number;
  prepared: number;
  /** Cards with nothing to go by yet: no preparation, and too little for a first check. */
  toPrepare: number;
  /** Cards with nothing left to check, by the companion or, without it, by the first check. */
  readyCards: number;
  /** Cards with something still to sort out, or changed since they were prepared. */
  toCheck: number;
  loggedDives: number;
  /** The dive sites the diver chose for the trip, in brief. */
  chosenSites: ChosenSiteBrief[];
  /** To-dos not done yet. */
  openTodos: number;
  /** All to-dos, done or not: with the cards, how far the whole preparation is. */
  todoCount: number;
  updatedAt: string;
}

export type ChosenSiteBrief = Pick<TripSite, "id" | "name" | "minDepthM" | "maxDepthM" | "distanceKm">;

export interface LoggedDiveLink {
  id: string;
  /** Null when the dive is no longer in the log. */
  seq: number | null;
  start: string | null;
  site: string | null;
  maxDepthM: number | null;
  durationMin: number | null;
  score: number | null;
  /** A decompression dive: 24 h before flying. */
  deco: boolean;
  /** The species seen. */
  life: string[];
}

export interface TripCardView extends Omit<TripDive, "prep" | "loggedDiveIds" | "preparedFor"> {
  prep: SavedText | null;
  /** The first check, from the log and the diver's cards. */
  check: CardCheck;
  state: CardState;
  /** What changed on the card since it was prepared. */
  changes: PlanChange[];
  /** The numbers the preparation is built on, from the dives logged before the card's day. */
  facts: DivePrep;
  /** The notes for this dive; the problems that keep coming back are on the trip, once. */
  notes: string[];
  logged: LoggedDiveLink[];
  /** Dives logged on the card's day that no card of the trip is linked to yet. */
  loggedThatDay: LoggedDiveLink[];
  /** The proposed site this card is about, if there is one: its depths, distance and why it suits the diver. */
  siteInfo: TripSite | null;
  /** To-dos about this card not done yet. */
  openTodos: number;
}

/** The rest before the trip: from the last logged dive, or the last dive of an earlier trip if that is later. */
export interface BreakBefore {
  days: number;
  after: { kind: "dive"; seq: number; date: string } | { kind: "trip"; id: string; name: string; date: string };
}

/** Time from the end of the last dive to the next flight, against DAN's guidance. */
export interface FlightCheck {
  flight: TripFlight;
  /** "YYYY-MM-DDTHH:MM", local time. */
  lastDiveEnd: string;
  hours: number;
  /** 12 h after a single no-deco dive, 18 h after repetitive or multi-day diving, 24 h after a deco dive. */
  neededHours: 12 | 18 | 24;
  /** The last dive is a logged one, not the plan. */
  logged: boolean;
  /** The last dive or the flight has no time on its card, so a cautious one was assumed. */
  timeAssumed: boolean;
}

export interface TripView extends TripRow {
  summary: SavedText | null;
  breakBefore: BreakBefore | null;
  flight: FlightCheck | null;
  /** Problems on at least 2 of the last 10 dives before the trip. */
  recurringIssues: DivePrep["recurringIssues"];
  dives: TripCardView[];
  /** The dive shop and the sites proposed around it, for the diver to choose. */
  shop: TripShop | null;
  sites: TripSite[];
  siteNotes: SavedText | null;
  todos: TripTodo[];
  emergency: TripEmergency | null;
  /** The packing list's lines ticked off. */
  packed: string[];
  /** The diver's own gear in the bag, with its weights (TripDeck's packing list takes it). */
  bag: BagItem[];
  /** Sites of the wish list on their way to TripDeck. */
  wishes: ReturnType<typeof wishesForTrip>;
  /** The trip as it was dived; null until a dive is logged. */
  recap: TripRecap | null;
  /** Made here, not in TripDeck: it can be edited here. */
  own: boolean;
  /** The trip's dates as saved; startDate and endDate fall back to its cards'. */
  dates: { start?: string; end?: string };
  flights: TripFlight[];
}

export interface TripRecap extends PeriodSummary {
  photos: { url: string; caption?: string; seq: number }[];
  /** What the diving cost, by the dives logged. */
  costPerDive: { amount: number; currency: string } | null;
}

/** The dives linked to the trip's cards, and those logged between its first and last day. */
export function tripRecap(plan: TripPlan, records: DiveRecord[]): TripRecap | null {
  const [start, end] = span(plan);
  const linked = new Set(plan.dives.flatMap((d) => d.loggedDiveIds));
  const within = (r: DiveRecord) => {
    const date = effectiveDive(r).start?.slice(0, 10);
    return linked.has(r.id) || (!!date && !!start && date >= start && date <= (end ?? start));
  };
  const log = chronological(records);
  const dates = log.filter(within).flatMap((r) => effectiveDive(r).start?.slice(0, 10) ?? []);
  const summary = periodSummary(records, within, [start, ...dates].filter((d): d is string => !!d).sort()[0] ?? "9999");
  if (!summary.dives) return null;
  const { diveCost: cost } = plan;
  return {
    ...summary,
    photos: log.flatMap((r, i) => (within(r) && !r.details.leaveOut ? (r.details.photos ?? []).map((p) => ({ ...p, seq: i + 1 })) : [])),
    costPerDive: cost && cost.amount > 0 ? { amount: Math.round((cost.amount / summary.dives) * 100) / 100, currency: cost.currency } : null,
  };
}

const DAY_MS = 86_400_000;
const day = (date: Date) => date.toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** The trip's first and last day: its own dates, else its cards' dates. */
function span(plan: TripPlan): [string | null, string | null] {
  const dates = plan.dives.flatMap((d) => (d.date ? [d.date] : [])).sort();
  const start = plan.startDate ?? dates[0] ?? null;
  const end = plan.endDate ?? (dates.length ? dates[dates.length - 1] : start);
  return [start, end && start && end < start ? start : end];
}

/** Works out a card's first check. */
/** Dived, or its day gone: there is nothing left to prepare or check. */
const isOver = (card: TripDive, today: string): boolean => card.loggedDiveIds.length > 0 || (!!card.date && card.date < today);

export type CardChecker = (card: TripDive) => CardCheck;

export function tripRow(plan: TripPlan, today: Date = new Date(), check?: CardChecker): TripRow {
  const [start, end] = span(plan);
  const now = day(today);
  const states = plan.dives.map((d) => cardState(d, d.verdict || d.prep ? undefined : check?.(d)));
  const when: TripWhen = !start ? "undated" : now < start ? "upcoming" : end && now > end ? "past" : "now";
  return {
    id: plan.id,
    name: plan.name,
    destination: plan.destination ?? null,
    startDate: start,
    endDate: end,
    when,
    daysUntil: start ? daysBetween(now, start) : null,
    cards: plan.dives.length,
    diveDays: new Set(plan.dives.map((d) => d.date ?? `day ${d.day ?? d.itemId}`)).size,
    prepared: plan.dives.filter((d) => d.prep).length,
    toPrepare: states.filter((s, i) => s === "none" && !isOver(plan.dives[i], now)).length,
    readyCards: states.filter(isReady).length,
    toCheck: states.filter(isToCheck).length,
    loggedDives: plan.dives.reduce((n, d) => n + d.loggedDiveIds.length, 0),
    chosenSites: (plan.sites ?? [])
      .filter((s) => s.status === "chosen")
      .map(({ id, name, minDepthM, maxDepthM, distanceKm }) => ({ id, name, minDepthM, maxDepthM, distanceKm })),
    openTodos: (plan.todos ?? []).filter((t) => !t.done).length,
    todoCount: (plan.todos ?? []).length,
    updatedAt: plan.updatedAt,
  };
}

const ORDER: Record<TripWhen, number> = { now: 0, upcoming: 1, undated: 2, past: 3 };

/** Under way first, then the next ones by date, the undated, and the past ones newest first. */
export function tripsView(plans: TripPlan[], today: Date = new Date(), checker?: (plan: TripPlan) => CardChecker): { trips: TripRow[]; next: TripRow | null } {
  const trips = plans
    .map((p) => tripRow(p, today, checker?.(p)))
    .sort((a, b) => {
      if (a.when !== b.when) return ORDER[a.when] - ORDER[b.when];
      const byDate = (a.startDate ?? "").localeCompare(b.startDate ?? "");
      return (a.when === "past" ? -byDate : byDate) || a.name.localeCompare(b.name);
    });
  return { trips, next: trips.find((t) => t.when === "now" || t.when === "upcoming") ?? null };
}

const dated = (plan: TripPlan) => plan.dives.filter((d): d is TripDive & { date: string } => !!d.date);

export function breakBefore(plan: TripPlan, plans: TripPlan[], records: DiveRecord[]): BreakBefore | null {
  const first = dated(plan)[0]?.date ?? plan.startDate;
  if (!first) return null;
  const log = chronological(records);
  let after: BreakBefore["after"] | null = null;
  log.forEach((r, i) => {
    const date = effectiveDive(r).start?.slice(0, 10);
    if (date && date < first && (!after || date >= after.date)) after = { kind: "dive", seq: i + 1, date };
  });
  for (const other of plans) {
    if (other.id === plan.id) continue;
    const last = dated(other)
      .map((d) => d.date)
      .filter((d) => d < first)
      .pop();
    if (last && (!after || last > after.date)) after = { kind: "trip", id: other.id, name: other.name, date: last };
  }
  const found = after as BreakBefore["after"] | null;
  return found ? { days: daysBetween(found.date, first), after: found } : null;
}

const MINUTE_MS = 60_000;
const at = (date: string, time: string) => Date.parse(`${date}T${time}:00Z`);
const stamp = (ms: number) => new Date(ms).toISOString().slice(0, 16);

/**
 * The first flight after the trip's last dive, and the hours between. A dive without a time counts as
 * ending at 18:00, an outing as about 90 minutes per dive from its start, and a flight without a time
 * as leaving at the first moment of its day (or right after the dive, on the same day): when unsure,
 * the gap comes out shorter, never longer. Times are local, as on TripDeck's cards.
 * A day that is over, or whose planned dives are all in the log, counts as it was dived.
 */
export function flightAfterDiving(plan: TripPlan, records: DiveRecord[] = [], today?: string): FlightCheck | null {
  const cards = dated(plan);
  if (!plan.flights?.length) return null;
  const [start, end_] = span(plan);
  if (!start) return null;
  const dived = records.flatMap((r) => {
    const { start: s, durationS } = effectiveDive(r);
    return s && s.slice(0, 10) >= start && s.slice(0, 10) <= (end_ ?? start) ? [{ date: s.slice(0, 10), end: at(s.slice(0, 10), s.slice(11, 16) || "18:00") + durationS * 1000, deco: analyzeRecord(r).metrics.hadDeco, timed: s.length >= 16 }] : [];
  });
  const planned = cards.filter((c) => {
    const logged = dived.filter((d) => d.date === c.date).length;
    const all = cards.filter((x) => x.date === c.date).reduce((n, x) => n + (x.dives ?? 1), 0);
    return !logged || (logged < all && (!today || c.date >= today));
  });
  const ends = [
    ...planned.map((c) => ({ date: c.date, end: c.startTime ? at(c.date, c.startTime) + (c.dives ?? 1) * 90 * MINUTE_MS : at(c.date, "18:00"), logged: false, timed: !!c.startTime })),
    ...dived.map((d) => ({ date: d.date, end: d.end, logged: true, timed: d.timed })),
  ];
  if (!ends.length) return null;
  const last = ends.reduce((a, b) => (b.end > a.end ? b : a));
  const { end } = last;
  // Flights are sorted; the first one from the last dive's day on is the one that counts.
  const flight = plan.flights.find((f) => f.date >= last.date);
  if (!flight) return null;
  const departs = flight.time ? at(flight.date, flight.time) : Math.max(at(flight.date, "00:00"), end);
  const deco = dived.some((d) => d.deco && end - d.end < 2 * DAY_MS);
  const repetitive = planned.reduce((n, d) => n + (d.dives ?? 1), 0) + dived.length > 1;
  return {
    flight,
    lastDiveEnd: stamp(end),
    hours: Math.round(((departs - end) / 3_600_000) * 10) / 10,
    neededHours: deco ? 24 : repetitive ? 18 : 12,
    logged: last.logged,
    timeAssumed: !last.timed || !flight.time,
  };
}

/** For a trip's cards: the numbers from the log, and the first check made of them. */
function cardFacts(plan: TripPlan, records: DiveRecord[], kit: Kit, today: Date, lang: Lang) {
  const tank = withUsualTank({}, records, kit, tripSet(kit, records, plan)?.id);
  const firstDay = dated(plan).map((d) => d.date).sort()[0];
  return (card: TripDive): { facts: DivePrep; check: CardCheck } => {
    const facts = prepareDive(records, { site: card.site, maxDepthM: card.maxDepthM, gas: card.gas, dives: card.dives, date: card.date, ...tank }, today, lang);
    if (isOver(card, day(today))) return { facts, check: { status: null, reasons: [] } };
    return { facts, check: checkCard(card, facts, { certs: kit.certs, documents: kit.documents, firstDay: !card.date || card.date === firstDay }, day(today), lang) };
  };
}

/** The first checks for the lists of trips; a trip that is over has none to make. */
export function firstChecks(records: DiveRecord[], kit: Kit, today: Date = new Date()): (plan: TripPlan) => CardChecker {
  return (plan) => {
    const end = span(plan)[1];
    if (end && end < day(today)) return () => ({ status: null, reasons: [] });
    const facts = cardFacts(plan, records, kit, today, "en");
    return (card) => facts(card).check;
  };
}

/** A saved trip for the app; the preparation's texts in `lang`, the gas plans for the tank `kit` says the diver uses. */
export function tripView(plans: TripPlan[], records: DiveRecord[], id: string, today: Date = new Date(), lang: Lang = "en", kit: Kit = emptyKit()): TripView | null {
  const plan = plans.find((p) => p.id === id);
  if (!plan) return null;
  const log = chronological(records);
  const links = new Map<string, LoggedDiveLink>(
    log.map((r, i) => {
      const dive = effectiveDive(r);
      const { metrics } = analyzeRecord(r);
      return [r.id, { id: r.id, seq: i + 1, start: dive.start, site: dive.site, maxDepthM: metrics.maxDepthM, durationMin: metrics.durationMin, score: metrics.score, deco: metrics.hadDeco, life: cleanLife(r.details.marineLife ?? []) }];
    }),
  );
  const link = (id: string): LoggedDiveLink =>
    links.get(id) ?? { id, seq: null, start: null, site: null, maxDepthM: null, durationMin: null, score: null, deco: false, life: [] };
  const linked = new Set(plan.dives.flatMap((d) => d.loggedDiveIds));
  const prepared = cardFacts(plan, records, kit, today, lang);
  const checks = new Map(plan.dives.map((d) => [d.itemId, prepared(d)]));
  const row = tripRow(plan, today, (d) => checks.get(d.itemId)!.check);

  return {
    ...row,
    summary: plan.summary,
    breakBefore: breakBefore(plan, plans, records),
    flight: flightAfterDiving(plan, records, day(today)),
    recurringIssues: prepareDive(records, { date: row.startDate ?? undefined }, today, lang).recurringIssues,
    shop: plan.shop ?? null,
    sites: plan.sites ?? [],
    siteNotes: plan.siteNotes ?? null,
    emergency: plan.emergency ?? null,
    packed: plan.packed ?? [],
    bag: bagItems(kit, records, plan),
    wishes: wishesForTrip(kit, plan.id),
    recap: tripRecap(plan, records),
    own: !!plan.own,
    dates: { start: plan.startDate, end: plan.endDate },
    flights: plan.flights ?? [],
    todos: plan.todos ?? [],
    dives: plan.dives.map(({ prep, loggedDiveIds, preparedFor, ...card }) => {
      const { facts, check } = checks.get(card.itemId)!;
      const whole = { ...card, prep, preparedFor };
      const shared = recurringNote(facts.recurringIssues, lang);
      return {
        ...card,
        prep,
        facts,
        check,
        state: cardState(whole, check),
        changes: planChanges(whole),
        notes: facts.notes.filter((n) => n !== shared),
        logged: loggedDiveIds.map(link),
        loggedThatDay: card.date ? log.filter((r) => r.dive.start?.slice(0, 10) === card.date && !linked.has(r.id)).map((r) => link(r.id)) : [],
        siteInfo: siteForCard(plan.sites, card),
        openTodos: (plan.todos ?? []).filter((t) => t.itemId === card.itemId && !t.done).length,
      };
    }),
  };
}

/** The local calendar day of `date`, "YYYY-MM-DD" (the cards' dates are local to the trip). */
export function localDay(date: Date, plusDays = 0): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() + plusDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** The dive cards of today, or else of tomorrow, by start time: what the diver dives next. */
export function diveDayAhead<C extends { date?: string; startTime?: string }>(cards: C[], now: Date): { when: "today" | "tomorrow"; cards: C[] } | null {
  for (const [when, date] of [
    ["today", localDay(now)],
    ["tomorrow", localDay(now, 1)],
  ] as const) {
    const found = cards.filter((c) => c.date === date).sort((a, b) => (a.startTime ?? "").localeCompare(b.startTime ?? ""));
    if (found.length) return { when, cards: found };
  }
  return null;
}
