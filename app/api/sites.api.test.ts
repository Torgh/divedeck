import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearSiteCache } from "@/lib/server/siteSources";
import { TripStore } from "@/lib/server/tripStore";
import { proposeSites } from "@/lib/trip";
import { GET as forecast } from "./sites/forecast/route";
import { PUT as addSite } from "./trips/[id]/sites/route";
import { GET as search } from "./trips/[id]/sites/search/route";
import { ctx, json, read, req, tempHomePerTest } from "./apiTestKit";

tempHomePerTest();
const osm = (id: number, name: string, lat: number) => ({ type: "node", id, lat, lon: 34.52, tags: { name, sport: "scuba_diving", "scuba_diving:maxdepth": "30" } });
let asked: string[];
let sea: unknown;
let down: boolean;

beforeEach(async () => {
  clearSiteCache();
  asked = [];
  sea = {};
  down = false;
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(new URL(url).hostname);
    if (down) throw new TypeError("fetch failed");
    if (url.includes("geocoding")) return Response.json(url.includes("Nowhere") ? {} : { results: [{ latitude: 28.48, longitude: 34.49, name: "Dahab", country: "Egypt" }] });
    return Response.json(url.includes("marine") ? sea : { elements: [osm(2, "Blue Hole", 28.57), osm(1, "Lighthouse", 28.5)] });
  });
  await new TripStore().save({ id: "dahab", name: "Dahab", destination: "Dahab, Egypt", dives: [] });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const find = async (query = "") => read(await search(req(`/api/trips/dahab/sites/search${query}`), ctx("dahab")));

describe("finding dive sites for a trip", () => {
  it("looks around the destination, and adds what the diver picks as chosen", async () => {
    const [status, found] = await find();
    expect(status).toBe(200);
    expect(found).toMatchObject({ place: { place: "Dahab, Egypt" }, more: 0, known: 0 });
    expect(found.sites.map((s: { name: string }) => s.name)).toEqual(["Lighthouse", "Blue Hole"]);
    const { id, name, lat, lng, maxDepthM, url } = found.sites[1];
    expect(await read(await addSite(json("/api/trips/dahab/sites", "PUT", { id, name, lat, lng, maxDepthM, source: url }), ctx("dahab")))).toEqual([200, { added: "osm-node-2" }]);
    expect((await new TripStore().get("dahab"))!.sites).toEqual([{ id: "osm-node-2", name: "Blue Hole", lat: 28.57, lng: 34.52, maxDepthM: 30, source: "https://www.openstreetmap.org/node/2", why: "", status: "chosen", profile: null }]);
    const [, again] = await find();
    expect([again.sites.length, again.known]).toEqual([1, 1]);
  });

  it("looks around the dive shop first, and measures from it", async () => {
    await new TripStore().update("dahab", (p) => proposeSites(p, { name: "Shop", lat: 28.5, lng: 34.52 }, [{ id: "osm-node-2", name: "Blue Hole", why: "Famous." }, { id: "x", name: "Other", why: "." }]));
    expect((await find())[1].place.place).toBe("Shop");
    expect(asked).not.toContain("geocoding-api.open-meteo.com");
    // One the companion proposed keeps its reason; a new one gets its distance.
    for (const [id, name, lat] of [["osm-node-2", "Blue Hole", 28.57], ["osm-node-1", "Lighthouse", 28.59]] as const) await addSite(json("/api/trips/dahab/sites", "PUT", { id, name, lat, lng: 34.52 }), ctx("dahab"));
    const sites = (await new TripStore().get("dahab"))!.sites!;
    expect(sites.map((s) => [s.id, s.status, s.why, s.distanceKm])).toEqual([["osm-node-2", "chosen", "Famous.", undefined], ["x", "proposed", ".", undefined], ["osm-node-1", "chosen", "", 10]]);
  });

  it("says what went wrong: no such place, no internet, a bad request", async () => {
    expect(await find("?place=Nowhere")).toEqual([400, { error: 'No place called "Nowhere" was found.' }]);
    expect((await find("?km=500"))[0]).toBe(400);
    down = true;
    expect(await find()).toEqual([503, { error: "The map service can't be reached or is busy." }]);
    expect((await read(await search(req("/api/trips/none/sites/search"), ctx("none"))))[0]).toBe(404);
  });
});

describe("the sea forecast at a site", () => {
  const ask = async (start: string) => read(await forecast(req(`/api/sites/forecast?lat=28.57&lng=34.52&start=${start}&days=2&today=2027-02-10`), ctx("")));
  const day = (wave: number | null) => ({ daily: { time: ["2027-02-11"], wave_height_max: [wave], wave_period_max: [null] } });

  it("gives the days there are, none inland, and says when the trip is too far off", async () => {
    sea = day(0.8);
    expect(await ask("2027-02-11")).toEqual([200, { days: [expect.objectContaining({ date: "2027-02-11", waveMaxM: 0.8 })], tooFar: false }]);
    clearSiteCache();
    sea = day(null);
    expect(await ask("2027-02-11")).toEqual([200, { days: [], tooFar: false }]);
    expect(await ask("2027-06-01")).toEqual([200, { days: [], tooFar: true }]);
    down = true;
    clearSiteCache();
    expect((await ask("2027-02-11"))[0]).toBe(503);
  });
});
