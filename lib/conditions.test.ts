import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compass, geocodeUrl, NoConditionsError, parseGeocode, placeNames, pointFromTrips, readConditions, seaUrl, WeatherUnreachableError, weatherUrl } from "./conditions";
import { errorText } from "./errorText";
import { translate } from "./i18n";
import { manualDive } from "./manualDive";
import { TRIP_FORMAT, type TripDive, type TripPlan } from "./trip";
import { fillConditions } from "./server/conditionsSource";
import { DiveStore } from "./server/diveStore";
import { KitStore } from "./server/kitStore";
import { clearSiteCache } from "./server/siteSources";
import { TripStore } from "./server/tripStore";
import { isolateEnv, restoreEnv } from "../test-env";

const AT = "2026-12-13T10:00:00.000Z";
const dive = (over: { site?: string; location?: string; start?: string } = {}) =>
  manualDive({ start: over.start ?? "2026-09-25T20:29", maxDepthM: 39, durationMin: 33, site: over.site, location: over.location }, AT, "c".repeat(24));
const card = (over: Partial<TripDive>): TripDive => ({ itemId: "i", title: "Boat", date: "2026-09-25", prep: null, ...over }) as TripDive;
const trip = (dives: TripDive[], sites: TripPlan["sites"] = []): TripPlan => ({ format: TRIP_FORMAT, version: 1, id: "t", name: "T", createdAt: AT, updatedAt: AT, summary: null, dives, sites }) as TripPlan;

const HOURS = ["2026-09-25T19:00", "2026-09-25T20:00"];
const WEATHER = { hourly: { time: HOURS, temperature_2m: [18.24, 17.06], wind_speed_10m: [12.4, 14.6], wind_gusts_10m: [20, 31], wind_direction_10m: [40, 225], cloud_cover: [10, 75], precipitation: [0, 0.4] } };
const SEA = { hourly: { time: HOURS, wave_height: [0.5, 0.62], sea_surface_temperature: [24, 24.1] } };

describe("a dive's conditions", () => {
  it("are placed by the trip card of the day, a trip site, or the dive's location and site", () => {
    const r = dive({ site: "Abu Nuhas", location: "Hurghada, Egypt" });
    expect(pointFromTrips(r, [trip([card({ site: "Abu Nuhas", lat: 27.5, lng: 33.9 })])])).toEqual({ lat: 27.5, lng: 33.9, place: "Abu Nuhas" });
    expect(pointFromTrips(r, [trip([card({ site: "Elsewhere", lat: 1, lng: 1 })], [{ id: "s", name: "abu nuhas", lat: 27.6, lng: 33.8 } as never])])).toEqual({ lat: 27.6, lng: 33.8, place: "abu nuhas" });
    // No site on the dive: the day's only card.
    expect(pointFromTrips(dive(), [trip([card({ lat: 2, lng: 3 })])])).toEqual({ lat: 2, lng: 3, place: "Boat" });
    expect(pointFromTrips(r, [])).toBeNull();
    expect(placeNames(r)).toEqual(["Hurghada, Egypt", "Abu Nuhas"]);
    expect(geocodeUrl("Hurghada, Egypt")).toContain("name=Hurghada&");
    expect(parseGeocode({ results: [{ latitude: 27.2, longitude: 33.8, name: "Hurghada", country: "Egypt" }] })).toEqual({ lat: 27.2, lng: 33.8, place: "Hurghada, Egypt" });
    expect(parseGeocode({})).toBeNull();
  });

  it("ask the archive, or the forecast API for a recent day, and read the dive's hour", () => {
    const p = { lat: 52, lng: 20.5, place: "Mszczonów" };
    expect(weatherUrl(p, "2026-09-25", "2026-12-13")).toMatch(/^https:\/\/archive-api\.open-meteo\.com\/v1\/archive\?.*start_date=2026-09-25/);
    expect(weatherUrl(p, "2026-12-01", "2026-12-13")).toMatch(/^https:\/\/api\.open-meteo\.com\/v1\/forecast\?/);
    expect(seaUrl(p, "2026-09-25")).toContain("wave_height");
    expect(readConditions(p, "2026-09-25T20:29:00", WEATHER, SEA, AT)).toEqual({
      hour: "2026-09-25T20:00", place: "Mszczonów", lat: 52, lng: 20.5,
      airTempC: 17.1, windKmh: 15, gustKmh: 31, windFromDeg: 225, cloudPercent: 75, rainMm: 0.4, waveM: 0.6, waterTempC: 24.1, fetchedAt: AT,
    });
    expect(readConditions(p, "2026-09-25T23:00:00", WEATHER, null, AT)).toMatchObject({ airTempC: null, waveM: null });
    expect([0, 44, 225, 350, -90].map(compass)).toEqual(["N", "NE", "SW", "N", "W"]);
  });
});

describe("looking them up", () => {
  let home: string;
  const saved = { ...process.env };
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "adm-cond-"));
    isolateEnv(home);
    clearSiteCache();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    restoreEnv(saved);
    fs.rmSync(home, { recursive: true, force: true });
  });

  it("geocodes the location, fetches the hour and saves it on the dive", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(new URL(url).hostname);
      if (url.includes("geocoding")) return Response.json(url.includes("Nowhere") ? {} : { results: [{ latitude: 52, longitude: 20.5, name: "Mszczonów", country: "Poland" }] });
      if (url.includes("marine")) return new Response("no sea here", { status: 400 });
      return Response.json(WEATHER);
    });
    const store = new DiveStore();
    await store.addManual(dive({ site: "Deepspot", location: "Nowhere" }));
    const c = await fillConditions("c".repeat(24), "2026-12-13", store, new TripStore());
    expect(asked).toEqual(["geocoding-api.open-meteo.com", "geocoding-api.open-meteo.com", "archive-api.open-meteo.com", "marine-api.open-meteo.com"]);
    expect(c).toMatchObject({ place: "Mszczonów, Poland", airTempC: 17.1, waveM: null });
    expect((await store.get("c".repeat(24)))?.details.conditions?.windKmh).toBe(15);
  });

  it("takes the place the diver put the site at on the map, without asking for one", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(new URL(url).hostname);
      return Response.json(url.includes("marine") ? {} : WEATHER);
    });
    await new KitStore().update({ sitePositions: [{ name: "Zakrzówek", lat: 50.04, lng: 19.91 }] });
    const store = new DiveStore();
    await store.addManual(dive({ site: "zakrzówek", location: "Kraków, Poland" }));
    expect(await fillConditions("c".repeat(24), "2026-12-13", store, new TripStore())).toMatchObject({ place: "Zakrzówek", lat: 50.04, lng: 19.91 });
    expect(asked).toEqual(["archive-api.open-meteo.com", "marine-api.open-meteo.com"]);
  });

  it("says the weather service can't be reached, without internet or when it answers an error", async () => {
    const store = new DiveStore();
    await store.addManual(dive({ location: "Jaworzno" }));
    const lookUp = () => fillConditions("c".repeat(24), "2026-12-13", store, new TripStore());
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(lookUp()).rejects.toThrow(WeatherUnreachableError);
    // The place is found, the weather itself isn't.
    vi.stubGlobal("fetch", async (url: string) =>
      url.includes("geocoding") ? Response.json({ results: [{ latitude: 50.2, longitude: 19.3, name: "Jaworzno" }] }) : new Response("", { status: 502 }),
    );
    const message = await lookUp().catch((e: Error) => e.message);
    for (const lang of ["pl", "es"] as const) expect(errorText(String(message), lang)).toBe(translate(lang, "errors.weather"));
    expect((await store.get("c".repeat(24)))?.details.conditions).toBeUndefined();
  });

  it("says what to fill in when the dive can't be placed or dated", async () => {
    vi.stubGlobal("fetch", async () => Response.json({}));
    const store = new DiveStore();
    await store.addManual(dive({ site: "Nowhere" }));
    await expect(fillConditions("c".repeat(24), "2026-12-13", store, new TripStore())).rejects.toThrow(NoConditionsError);
    await expect(fillConditions("c".repeat(24), "2026-01-01", store, new TripStore())).rejects.toThrow(/future/);
    await expect(fillConditions("nope", "2026-12-13", store, new TripStore())).rejects.toThrow(/No dive/);
    const bare = manualDive({ start: "2026-09-25T20:29", maxDepthM: 10, durationMin: 20 }, AT, "d".repeat(24));
    bare.dive.start = null;
    await store.addManual(bare);
    await expect(fillConditions("d".repeat(24), "2026-12-13", store, new TripStore())).rejects.toThrow(/no date/);
  });
});
