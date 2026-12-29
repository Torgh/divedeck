/**
 * On a dive trip, from the dives actually logged: when it is safe to fly (DAN's guidance), how many
 * days in a row the diver has dived, and the dives of the last day still missing the lead and how
 * they felt (asked for in the evening, while it is fresh). Times are the dive computer's local time.
 */

import type { TripFlight, TripPlan } from "./trip";
import { analyzeRecord, chronological, type DiveRecord, effectiveDive } from "./record";

/** The diver's local time as the dive computer writes it, "YYYY-MM-DDTHH:MM". */
export function localNow(d = new Date()): string {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const HOUR_MS = 3_600_000;
const parse = (local: string) => Date.parse(`${local.slice(0, 16)}:00Z`);
const stamp = (ms: number) => new Date(ms).toISOString().slice(0, 16);

export interface NoFly {
  /** "YYYY-MM-DDTHH:MM", local. */
  lastDiveEnd: string;
  /** 12 h after one no-deco dive, 18 h after several dives or days, 24 h after a deco dive. */
  neededHours: 12 | 18 | 24;
  reason: "single" | "repetitive" | "deco";
  flyFrom: string;
  /** Hours from now until then; 0 or less: past. */
  hoursLeft: number;
}

/** When the diver may fly, from the dives of the last 48 hours; null when there were none. */
export function noFlyFromLog(records: DiveRecord[], now: string): NoFly | null {
  const t = parse(now);
  const recent = chronological(records)
    .map((r) => ({ r, d: effectiveDive(r) }))
    .filter(({ d }) => d.start && parse(d.start) <= t && t - parse(d.start) < 48 * HOUR_MS);
  if (!recent.length) return null;
  const end = Math.max(...recent.map(({ d }) => parse(d.start!) + d.durationS * 1000));
  const deco = recent.some(({ r }) => analyzeRecord(r).metrics.hadDeco);
  const reason = deco ? "deco" : recent.length > 1 ? "repetitive" : "single";
  const neededHours = reason === "deco" ? 24 : reason === "repetitive" ? 18 : 12;
  const flyFrom = end + neededHours * HOUR_MS;
  return { lastDiveEnd: stamp(end), neededHours, reason, flyFrom: stamp(flyFrom), hoursLeft: Math.round(((flyFrom - t) / HOUR_MS) * 10) / 10 };
}

/** The next flight of a trip against the dives in the log: what is left before it, or how much too soon it is. */
export interface FlightAhead {
  tripId: string;
  trip: string;
  flight: TripFlight;
  /** "YYYY-MM-DDTHH:MM", local; the start of the day (or now) for a flight without a time. */
  departs: string;
  timeAssumed: boolean;
  /** Hours from when one may fly to the departure; below 0 the flight is too soon. Null: no dive in the last 48 h. */
  marginHours: number | null;
  /** Out of the water by then for the last dive (18 h before, 24 h with a deco dive in the last 48 h); null once that has passed. */
  surfaceBy: string | null;
}

const FLIGHT_AHEAD_H = 72;

/** The soonest flight within three days, on a trip with diving before it. */
export function flightAhead(trips: TripPlan[], records: DiveRecord[], now: string): FlightAhead | null {
  const t = parse(now);
  const noFly = noFlyFromLog(records, now);
  const flights = trips.flatMap((trip) =>
    (trip.flights ?? [])
      // The flight there has no diving before it.
      .filter((f) => f.date >= now.slice(0, 10) && (noFly || trip.dives.some((d) => d.date && d.date <= f.date)))
      .map((flight) => ({ trip, flight, at: flight.time ? parse(`${flight.date}T${flight.time}`) : Math.max(parse(`${flight.date}T00:00`), t) }))
      .filter((f) => f.at >= t && f.at - t <= FLIGHT_AHEAD_H * HOUR_MS),
  );
  if (!flights.length) return null;
  const { trip, flight, at } = flights.reduce((a, b) => (b.at < a.at ? b : a));
  const by = at - (noFly?.reason === "deco" ? 24 : 18) * HOUR_MS;
  return {
    tripId: trip.id,
    trip: trip.name,
    flight,
    departs: stamp(at),
    timeAssumed: !flight.time,
    marginHours: noFly ? Math.round(((at - parse(noFly.flyFrom)) / HOUR_MS) * 10) / 10 : null,
    surfaceBy: by > t ? stamp(by) : null,
  };
}

/** A rest day after this many days of diving in a row (common advice on liveaboards and dive holidays). */
export const REST_AFTER_DAYS = 4;

/** Days in a row with dives, up to today (or yesterday, if not dived today yet), and today's dives. */
export function diveStreak(records: DiveRecord[], today: string): { days: number; divesToday: number; restAdvised: boolean } {
  const days = new Set(records.map((r) => effectiveDive(r).start?.slice(0, 10)).filter((d): d is string => !!d));
  const prev = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  let day = days.has(today) ? today : prev(today);
  let n = 0;
  while (days.has(day)) {
    n++;
    day = prev(day);
  }
  const divesToday = records.filter((r) => effectiveDive(r).start?.startsWith(today)).length;
  return { days: n, divesToday, restAdvised: n >= REST_AFTER_DAYS };
}

/** The dives of the last 24 hours still missing the lead carried, how the weighting felt, or how warm it was. */
export function stillToFill(records: DiveRecord[], now: string): { id: string; seq: number; missing: ("lead" | "weighting" | "warmth")[] }[] {
  const t = parse(now);
  return chronological(records).flatMap((r, i) => {
    const start = effectiveDive(r).start;
    if (!start || parse(start) > t || t - parse(start) >= 24 * HOUR_MS || r.details.leaveOut) return [];
    const missing = [...(r.details.ballastKg === undefined ? (["lead"] as const) : []), ...(!r.details.weighting ? (["weighting"] as const) : []), ...(!r.details.feltTemp ? (["warmth"] as const) : [])];
    return missing.length ? [{ id: r.id, seq: i + 1, missing }] : [];
  });
}
