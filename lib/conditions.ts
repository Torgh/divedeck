/**
 * The weather and sea at a dive's place and hour, from Open-Meteo (free, no key): the air, wind,
 * cloud and rain from its weather archive (or its forecast API for the last weeks, which the
 * archive doesn't have yet), and the waves and water from its marine API. The place comes from the
 * trip card planned that day, a site chosen for the trip, or Open-Meteo's geocoding of the dive's
 * location or site name. lib/server/conditionsSource.ts fetches them; this file builds the requests
 * and reads the answers. Tides are left out: there is no free source without a key.
 */

import type { DiveRecord } from "./record";
import type { TripPlan } from "./trip";

/** The dive can't be placed or dated: what to fill in first. */
export class NoConditionsError extends Error {}

/** The weather service didn't answer: no internet, or trouble on its side. Trying again may help. */
export class WeatherUnreachableError extends Error {}

export interface DiveConditions {
  /** The local hour the values are for, "YYYY-MM-DDTHH:00". */
  hour: string;
  /** Where they are for: the trip card's site, or the place the name was found as. */
  place: string;
  lat: number;
  lng: number;
  airTempC: number | null;
  windKmh: number | null;
  gustKmh: number | null;
  /** Where the wind comes from, degrees (0 = north). */
  windFromDeg: number | null;
  cloudPercent: number | null;
  rainMm: number | null;
  waveM: number | null;
  waterTempC: number | null;
  fetchedAt: string;
}

export interface Point {
  lat: number;
  lng: number;
  place: string;
}

const same = (a?: string | null, b?: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/** The dive's place from the trips: the card planned on its day (at its site, or the only one), or a trip site of that name. */
export function pointFromTrips(record: DiveRecord, trips: TripPlan[]): Point | null {
  const site = record.details.site ?? record.dive.site;
  const day = record.dive.start?.slice(0, 10);
  const cards = trips.flatMap((t) => t.dives.filter((d) => d.date === day && d.lat !== undefined && d.lng !== undefined));
  const card = cards.find((c) => same(c.site, site)) ?? (cards.length === 1 && !site ? cards[0] : undefined);
  if (card) return { lat: card.lat!, lng: card.lng!, place: card.site ?? card.title };
  for (const t of trips) {
    const s = t.sites?.find((x) => same(x.name, site) && x.lat !== undefined && x.lng !== undefined);
    if (s) return { lat: s.lat!, lng: s.lng!, place: s.name };
  }
  return null;
}

/** What to look up on the map when the trips don't place the dive: its location, else its site. */
export function placeNames(record: DiveRecord): string[] {
  const names = [record.details.location ?? record.dive.location, record.details.site ?? record.dive.site];
  return [...new Set(names.map((n) => n?.trim()).filter((n): n is string => !!n))];
}

export const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
export const ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive";
export const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
export const MARINE_URL = "https://marine-api.open-meteo.com/v1/marine";
/** The archive is a few days behind; the forecast API keeps about three months back. */
const RECENT_DAYS = 60;

export function geocodeUrl(name: string): string {
  // "Jaworzno, Poland" finds nothing; its first part does.
  return `${GEOCODING_URL}?${new URLSearchParams({ name: name.split(",")[0].trim(), count: "1", format: "json" })}`;
}

export function parseGeocode(json: unknown): Point | null {
  const r = (json as { results?: { latitude?: number; longitude?: number; name?: string; country?: string }[] }).results?.[0];
  if (typeof r?.latitude !== "number" || typeof r.longitude !== "number") return null;
  return { lat: r.latitude, lng: r.longitude, place: [r.name, r.country].filter(Boolean).join(", ") };
}

const HOURLY = "temperature_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m,cloud_cover,precipitation";

/** The weather on the dive's day: the archive, or the forecast API when the day is recent. */
export function weatherUrl(p: Point, day: string, today: string): string {
  const recent = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`) < RECENT_DAYS * 86_400_000;
  const params = new URLSearchParams({ latitude: String(p.lat), longitude: String(p.lng), hourly: HOURLY, timezone: "auto", start_date: day, end_date: day });
  return `${recent ? FORECAST_URL : ARCHIVE_URL}?${params}`;
}

export function seaUrl(p: Point, day: string): string {
  const params = new URLSearchParams({ latitude: String(p.lat), longitude: String(p.lng), hourly: "wave_height,sea_surface_temperature", timezone: "auto", start_date: day, end_date: day });
  return `${MARINE_URL}?${params}`;
}

type Hourly = { hourly?: { time?: string[] } & Record<string, (number | null)[] | string[] | undefined> };
const round = (n: unknown, digits = 1) => (typeof n === "number" && Number.isFinite(n) ? Math.round(n * 10 ** digits) / 10 ** digits : null);

/** The value of `key` at the hour, from an hourly Open-Meteo answer. */
function at(json: unknown, hour: string, key: string, digits = 1): number | null {
  const h = (json as Hourly | null)?.hourly;
  const i = h?.time?.indexOf(hour) ?? -1;
  return i < 0 ? null : round((h?.[key] as (number | null)[] | undefined)?.[i], digits);
}

/** The conditions at the dive's hour from the answers; the sea's is null away from the sea. */
export function readConditions(p: Point, start: string, weather: unknown, sea: unknown, fetchedAt: string): DiveConditions {
  const hour = `${start.slice(0, 13)}:00`;
  return {
    hour,
    place: p.place,
    lat: p.lat,
    lng: p.lng,
    airTempC: at(weather, hour, "temperature_2m"),
    windKmh: at(weather, hour, "wind_speed_10m", 0),
    gustKmh: at(weather, hour, "wind_gusts_10m", 0),
    windFromDeg: at(weather, hour, "wind_direction_10m", 0),
    cloudPercent: at(weather, hour, "cloud_cover", 0),
    rainMm: at(weather, hour, "precipitation"),
    waveM: at(sea, hour, "wave_height"),
    waterTempC: at(sea, hour, "sea_surface_temperature"),
    fetchedAt,
  };
}

/** "N", "NE"… for where the wind comes from. */
export function compass(deg: number): string {
  return ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}
