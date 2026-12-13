import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE as deleteDive, GET as getDive, PATCH as patchDive } from "./dives/[id]/route";
import { GET as getBin } from "./dives/bin/route";
import { GET as getLogbook } from "./logbook/route";
import { GET as getToday } from "./dives/today/route";
import { GET as getReady } from "./trips/[id]/ready/route";
import { DELETE as forgetConditions, POST as getConditions } from "./dives/[id]/conditions/route";
import { GET as getSites } from "./sites/route";
import { POST as renameSiteApi } from "./sites/rename/route";
import { GET as exportLogFile } from "./export/log/route";
import { GET as getVersions, POST as restoreVersion } from "./dives/[id]/history/route";
import { DELETE as purgeDive, POST as restoreDive } from "./dives/bin/[id]/route";
import { GET as getDives, POST as addDive } from "./dives/route";
import { GET as exportLog, POST as writePhoneFile } from "./export/route";
import { POST as importFiles } from "./import/route";
import { GET as getKit, PUT as putKit } from "./kit/route";
import { DELETE as removeSamples, GET as samplesInLog, POST as importSamples } from "./import/samples/route";
import { GET as migrateStatus, POST as migrate } from "./migrate/route";
import { POST as linkDive } from "./trips/[id]/dives/route";
import { POST as chooseSite } from "./trips/[id]/sites/route";
import { POST as setCard } from "./trips/[id]/cards/route";
import { DELETE as removeTodo, PATCH as tickTodo, POST as addTodo } from "./trips/[id]/todos/route";
import { DELETE as deleteTrip, GET as getTrip } from "./trips/[id]/route";
import { GET as getTrips } from "./trips/route";
import { GET as getVersion } from "./version/route";
import { buildPhoneDives, phoneFile } from "../../lib/phoneDives";
import { TripStore } from "../../lib/server/tripStore";
import { proposeSites } from "../../lib/trip";
import { isolateEnv, restoreEnv } from "../../test-env";

/** The route handlers, called as Next.js calls them, against a temporary data folder. */

const ROOT = path.resolve(__dirname, "..", "..");
const URL_BASE = "http://localhost:3001";
const saved = { ...process.env };
let home: string;

const req = (p: string, init: RequestInit & { headers?: Record<string, string> } = {}) =>
  new Request(URL_BASE + p, { ...init, headers: { host: "localhost:3001", ...init.headers } });
const json = (p: string, method: string, body: unknown) =>
  req(p, { method, body: JSON.stringify(body), headers: { "content-type": "application/json", origin: URL_BASE } });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const read = async (res: Response) => [res.status, await res.json()] as const;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "adm-api-"));
  isolateEnv(home);
});

afterEach(() => {
  restoreEnv(saved);
  fs.rmSync(home, { recursive: true, force: true });
});

function upload(files: { name: string; data: Uint8Array | string }[], origin: string | null = URL_BASE) {
  const form = new FormData();
  for (const f of files) form.append("files", new File([f.data as BlobPart], f.name));
  return req("/api/import", { method: "POST", body: form, headers: origin ? { origin } : {} });
}

describe("API", () => {
  it("starts with an empty log and loads the sample dives once", async () => {
    const [, empty] = await read(await getDives(req("/api/dives"), {}));
    expect(empty).toMatchObject({ dataFolder: home, dives: [] });
    expect(await read(await importSamples(json("/api/import/samples", "POST", {}), {}))).toEqual([200, { added: 9 }]);
    expect(await read(await importSamples(json("/api/import/samples", "POST", {}), {}))).toEqual([200, { added: 0 }]);
    const [, log] = await read(await getDives(req("/api/dives"), {}));
    expect(log.dives).toHaveLength(9);
    expect(log.version).toMatch(/^[0-9a-f]{16}$/);
  });

  it("takes the sample dives out of the log again, to the bin", async () => {
    await importSamples(json("/api/import/samples", "POST", {}), {});
    await importFiles(upload([{ name: "sw.uddf", data: fs.readFileSync(path.join(ROOT, "fixtures", "uddf", "shearwater-style.uddf")) }]), {});
    expect((await read(await samplesInLog(req("/api/import/samples"), {})))[1]).toMatchObject({ inLog: 9 });
    expect(await read(await removeSamples(req("/api/import/samples", { method: "DELETE", headers: { origin: URL_BASE } }), {}))).toEqual([200, { removed: 9 }]);
    const [, log] = await read(await getDives(req("/api/dives"), {}));
    expect(log.dives).toHaveLength(1); // the diver's own dive stays
    expect((await read(await samplesInLog(req("/api/import/samples"), {})))[1]).toMatchObject({ inLog: 0 });
    expect((await read(await getBin(req("/api/dives/bin"), {})))[1].dives).toHaveLength(9);
  });

  it("deletes a dive to the bin, restores it with its details, and removes it for good", async () => {
    await importFiles(upload([{ name: "sw.uddf", data: fs.readFileSync(path.join(ROOT, "fixtures", "uddf", "shearwater-style.uddf")) }]), {});
    const [, log] = await read(await getDives(req("/api/dives"), {}));
    const id = log.dives[0].id;
    await patchDive(json(`/api/dives/${id}`, "PATCH", { site: "Koparki", leaveOut: true }), ctx(id));
    expect((await read(await getDives(req("/api/dives"), {})))[1].dives[0].leftOut).toBe(true);

    const [status, deleted] = await read(await deleteDive(req(`/api/dives/${id}`, { method: "DELETE" }), ctx(id)));
    expect([status, deleted]).toMatchObject([200, { deleted: id, days: 30 }]);
    expect((await read(await getDives(req("/api/dives"), {})))[1].dives).toEqual([]);
    const [, bin] = await read(await getBin(req("/api/dives/bin"), {}));
    expect(bin.dives).toMatchObject([{ id, site: "Koparki" }]);
    expect(Date.parse(bin.dives[0].restoreUntil) - Date.parse(bin.dives[0].deletedAt)).toBe(30 * 86_400_000);

    await restoreDive(req(`/api/dives/bin/${id}`, { method: "POST" }), ctx(id));
    const [, back] = await read(await getDive(req(`/api/dives/${id}`), ctx(id)));
    expect(back.details).toMatchObject({ site: "Koparki", leaveOut: true });
    await patchDive(json(`/api/dives/${id}`, "PATCH", { leaveOut: false }), ctx(id));
    expect((await read(await getDive(req(`/api/dives/${id}`), ctx(id))))[1].details.leaveOut).toBeUndefined();

    await deleteDive(req(`/api/dives/${id}`, { method: "DELETE" }), ctx(id));
    await purgeDive(req(`/api/dives/bin/${id}`, { method: "DELETE" }), ctx(id));
    expect((await read(await getBin(req("/api/dives/bin"), {})))[1].dives).toEqual([]);
    expect(fs.readdirSync(path.join(home, "originals"))).toEqual([]);
    expect((await read(await deleteDive(req(`/api/dives/${id}`, { method: "DELETE" }), ctx(id))))[0]).toBe(404);
    expect((await read(await restoreDive(req(`/api/dives/bin/${id}`, { method: "POST" }), ctx(id))))[0]).toBe(404);
  });

  it("lists a dive's earlier versions with what is different now, and restores one", async () => {
    await importFiles(upload([{ name: "sw.uddf", data: fs.readFileSync(path.join(ROOT, "fixtures", "uddf", "shearwater-style.uddf")) }]), {});
    const id = (await read(await getDives(req("/api/dives"), {})))[1].dives[0].id;
    await patchDive(json(`/api/dives/${id}`, "PATCH", { site: "Koparki", buddy: "Ola" }), ctx(id));
    await patchDive(json(`/api/dives/${id}`, "PATCH", { site: "Zakrzówek" }), ctx(id));
    const [, list] = await read(await getVersions(req(`/api/dives/${id}/history`), ctx(id)));
    expect(list.versions.map((v: { changed: string[] }) => v.changed)).toEqual([["site"], ["site", "buddy"]]);
    await restoreVersion(json(`/api/dives/${id}/history`, "POST", { replacedAt: list.versions[0].replacedAt }), ctx(id));
    expect((await read(await getDive(req(`/api/dives/${id}`), ctx(id))))[1].details).toMatchObject({ site: "Koparki", buddy: "Ola" });
    expect((await read(await getVersions(req("/api/dives/nope/history"), ctx("nope"))))[0]).toBe(404);
  });

  it("adds a dive by hand, refusing what can't be a dive", async () => {
    const [status, { id }] = await read(await addDive(json("/api/dives", "POST", { start: "2026-07-02T10:30", maxDepthM: 18, durationMin: 45, gas: "EAN32", site: "Koparki" }), {}));
    expect(status).toBe(200);
    const [, dive] = await read(await getDive(req(`/api/dives/${id}`), ctx(id)));
    expect(dive.details).toMatchObject({ site: "Koparki", gas: { o2: 0.32, he: 0 } });
    expect(dive.findings.map((f: { title: string }) => f.title)).toContain("Logged by hand");
    expect((await read(await addDive(json("/api/dives", "POST", { start: "2026-07-02T10:30", maxDepthM: 18, durationMin: 45, gas: "fizzy" }), {})))[0]).toBe(400);
    expect((await read(await addDive(json("/api/dives", "POST", { start: "2026-07-02", maxDepthM: 18, durationMin: 45 }), {})))[0]).toBe(400);
  });

  it("downloads the log as CSV or UDDF", async () => {
    await importFiles(upload([{ name: "sw.uddf", data: fs.readFileSync(path.join(ROOT, "fixtures", "uddf", "shearwater-style.uddf")) }]), {});
    const csv = await exportLogFile(req("/api/export/log"), {});
    expect(csv.headers.get("content-disposition")).toMatch(/divedeck-log-.*\.csv/);
    expect((await csv.text()).split("\r\n")).toHaveLength(3);
    const uddf = await exportLogFile(req("/api/export/log?format=uddf"), {});
    expect(await uddf.text()).toContain("<uddf");
    expect((await exportLogFile(req("/api/export/log?format=pdf"), {})).status).toBe(400);
  });

  it("lists the dive sites and merges two names of one", async () => {
    for (const site of ["Koparki", "Kamieniołom Koparki"]) {
      await addDive(json("/api/dives", "POST", { start: site === "Koparki" ? "2026-07-02T10:30" : "2026-07-03T10:30", maxDepthM: 18, durationMin: 45, site }), {});
    }
    expect((await read(await getSites(req("/api/sites"), {})))[1].sites).toHaveLength(2);
    const [, merged] = await read(await renameSiteApi(json("/api/sites/rename", "POST", { from: ["Kamieniołom Koparki"], to: "Koparki" }), {}));
    expect(merged).toEqual({ changed: 1 });
    expect((await read(await getSites(req("/api/sites"), {})))[1].sites).toMatchObject([{ name: "Koparki", dives: [{}, {}] }]);
    expect((await read(await renameSiteApi(json("/api/sites/rename", "POST", { from: [], to: "x" }), {})))[0]).toBe(400);
  });

  it("looks up a dive's weather and forgets it again", async () => {
    vi.stubGlobal("fetch", async (url: string) =>
      Response.json(
        url.includes("geocoding")
          ? { results: [{ latitude: 50.2, longitude: 19.3, name: "Jaworzno" }] }
          : { hourly: { time: ["2026-07-02T10:00"], temperature_2m: [22], wind_speed_10m: [9] } },
      ),
    );
    try {
      const [, { id }] = await read(await addDive(json("/api/dives", "POST", { start: "2026-07-02T10:30", maxDepthM: 18, durationMin: 45, location: "Jaworzno" }), {}));
      const [status, body] = await read(await getConditions(json(`/api/dives/${id}/conditions`, "POST", {}), ctx(id)));
      expect([status, body.conditions]).toMatchObject([200, { place: "Jaworzno", airTempC: 22, windKmh: 9 }]);
      await forgetConditions(json(`/api/dives/${id}/conditions`, "DELETE", {}), ctx(id));
      expect((await read(await getDive(req(`/api/dives/${id}`), ctx(id))))[1].details.conditions).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("saves how a dive went, filters the log by its kind and rates the site", async () => {
    const [, { id }] = await read(await addDive(json("/api/dives", "POST", { start: "2026-07-02T10:30", maxDepthM: 18, durationMin: 45, site: "Koparki" }), {}));
    const patch = { feltTemp: "cold", visibilityM: 8, current: "light", ears: true, seasick: false, tags: ["boat", "night"], siteStars: 4, centre: " Nautica ", wouldReturn: "yes" };
    const [status, saved] = await read(await patchDive(json(`/api/dives/${id}`, "PATCH", patch), ctx(id)));
    expect(status).toBe(200);
    expect(saved.details).toMatchObject({ feltTemp: "cold", visibilityM: 8, current: "light", ears: true, tags: ["boat", "night"], siteStars: 4, centre: "Nautica", wouldReturn: "yes" });
    expect(saved.details.seasick).toBeUndefined();
    const [, log] = await read(await getDives(req("/api/dives"), {}));
    expect(log.dives[0].tags).toEqual(["boat", "night"]);
    expect((await read(await getSites(req("/api/sites"), {})))[1].sites[0]).toMatchObject({ stars: 4, wouldReturn: { yes: 1, no: 0 }, centres: ["Nautica"] });
    // An empty list clears the tags; a tag that isn't one is refused.
    expect((await read(await patchDive(json(`/api/dives/${id}`, "PATCH", { tags: [] }), ctx(id))))[1].details.tags).toBeUndefined();
    expect((await read(await patchDive(json(`/api/dives/${id}`, "PATCH", { tags: ["moon"] }), ctx(id))))[0]).toBe(400);
  });

  it("keeps the cards and dives before DiveDeck, and warns on a dive past them", async () => {
    await putKit(json("/api/kit", "PUT", { diver: { name: "Ola", divesBefore: 40 }, certs: [{ level: "aow", agency: "PADI" }] }), {});
    const [, { id }] = await read(await addDive(json("/api/dives", "POST", { start: "2026-09-25T20:29", maxDepthM: 39.2, durationMin: 33, centre: "x" }), {}));
    const [, book] = await read(await getLogbook(req("/api/logbook"), {}));
    expect(book).toMatchObject({ name: "Ola", limit: { maxDepthM: 30 }, experience: { logged: 1, before: 40, total: 41 }, dives: [{ number: 41, maxDepthM: 39.2, manual: true }] });
    expect((await read(await getDive(req(`/api/dives/${id}`), ctx(id))))[1].pastCert).toMatchObject({ maxDepthM: 30, cert: { agency: "PADI" } });
  });

  it("says what to sort out before a trip", async () => {
    await new TripStore().save({ id: "egypt", name: "Egypt", dives: [{ itemId: "c1", title: "Night dive", date: "2027-03-02", gas: "EAN32" }] });
    await putKit(json("/api/kit", "PUT", { items: [{ name: "Wetsuit", kind: "suit", thicknessMm: 5 }], documents: [{ kind: "insurance", expires: "2027-03-01" }] }), {});
    const [, ready] = await read(await getReady(req("/api/trips/egypt/ready?water=26"), ctx("egypt")));
    expect(ready).toMatchObject({ end: "2027-03-02", documents: [{ status: "expiresDuringTrip" }], missing: ["nitroxCard"], suits: [{ verdict: "fits" }], emergency: null });
    expect((await read(await getReady(req("/api/trips/egypt/ready?water=hot"), ctx("egypt"))))[0]).toBe(400);
    expect((await read(await getReady(req("/api/trips/nope/ready"), ctx("nope"))))[0]).toBe(404);
  });

  it("says when to fly and what the day's dives still miss", async () => {
    await addDive(json("/api/dives", "POST", { start: "2027-03-02T09:00", maxDepthM: 18, durationMin: 50 }), {});
    const [, today] = await read(await getToday(req("/api/dives/today?now=2027-03-02T20:00"), {}));
    expect(today).toMatchObject({ noFly: { flyFrom: "2027-03-02T21:50" }, streak: { days: 1 }, toFill: [{ missing: ["lead", "weighting", "warmth"] }] });
    expect((await read(await getToday(req("/api/dives/today?now=tonight"), {})))[0]).toBe(400);
  });

  it("saves what was seen and photo links, https only", async () => {
    const [, added] = await read(await addDive(json("/api/dives", "POST", { start: "2027-03-02T09:00", maxDepthM: 18, durationMin: 50, site: "Reef" }), {}));
    const id = (added as { id: string }).id;
    const patch = (body: object) => patchDive(json(`/api/dives/${id}`, "PATCH", body), ctx(id));
    expect((await read(await patch({ marineLife: ["Turtle", "turtle"], photos: [{ url: "https://photos.example/1" }] })))[0]).toBe(200);
    expect((await read(await patch({ photos: [{ url: "http://photos.example/1" }] })))[0]).toBe(400);
    const [, sites] = await read(await getSites(req("/api/sites"), {}));
    expect((sites as { sites: { life: unknown; photos: unknown[] }[] }).sites[0]).toMatchObject({ life: [{ name: "Turtle", dives: 1 }], photos: [{ url: "https://photos.example/1" }] });
  });

  it("imports uploaded files, reporting unreadable ones", async () => {
    const sw = fs.readFileSync(path.join(ROOT, "fixtures", "uddf", "shearwater-style.uddf"));
    const [status, body] = await read(await importFiles(upload([{ name: "sw.uddf", data: new Uint8Array(sw) }, { name: "x.uddf", data: "<html/>" }]), {}));
    expect(status).toBe(200);
    expect(body.results).toEqual([
      { file: "sw.uddf", added: 1, duplicates: 0 },
      { file: "x.uddf", error: expect.stringContaining("expected <uddf>") },
    ]);
  });

  it("imports the dives the phone app sends, with the same records as their UDDF files", async () => {
    const summer = new Uint8Array(fs.readFileSync(path.join(ROOT, "examples", "summer-2026.uddf")));
    const sent = buildPhoneDives([phoneFile("summer.uddf", summer, "2026-10-27T10:00:00.000Z").file], "2026-10-27T11:00:00.000Z");
    const [, body] = await read(
      await importFiles(
        upload([
          { name: "DiveDeck from phone 2026-10-27.divedeck.json", data: JSON.stringify(sent) },
          { name: "export.divedeck.json", data: JSON.stringify({ format: "divedeck/export" }) },
        ]),
        {},
      ),
    );
    expect(body.results).toEqual([
      { file: "summer.uddf (from the phone)", added: expect.any(Number), duplicates: 0 },
      { file: "export.divedeck.json", error: expect.stringContaining("Send to PC") },
    ]);
    // The same file dropped on the PC adds nothing more: the phone's dives got the same ids.
    const [, again] = await read(await importFiles(upload([{ name: "summer.uddf", data: summer }]), {}));
    expect(again.results).toEqual([{ file: "summer.uddf", added: 0, duplicates: body.results[0].added }]);
  });

  it("refuses uploads from other sites and empty uploads", async () => {
    expect((await importFiles(upload([{ name: "a.uddf", data: "x" }], null), {})).status).toBe(403);
    expect((await importFiles(upload([{ name: "a.uddf", data: "x" }], "https://evil.example"), {})).status).toBe(403);
    expect((await importFiles(upload([]), {})).status).toBe(400);
  });

  it("shows a dive and saves its details, which changes the log's version", async () => {
    await importSamples(json("/api/import/samples", "POST", {}), {});
    const [, log] = await read(await getDives(req("/api/dives"), {}));
    const id = log.dives[0].id;
    const [, dive] = await read(await getDive(req(`/api/dives/${id}`), ctx(id)));
    expect(dive).toMatchObject({ id, seq: 1, total: 9, dive: { site: "Koparki" } });

    const [, before] = await read(await getVersion(req("/api/version"), {}));
    const [status, saved] = await read(await patchDive(json(`/api/dives/${id}`, "PATCH", { buddy: "Ola", gas: "EAN32", tankVolumeL: 15 }), ctx(id)));
    expect(status).toBe(200);
    expect(saved.details).toEqual({ buddy: "Ola", gas: { o2: 0.32, he: 0 }, tankVolumeL: 15 });
    const [, after] = await read(await getVersion(req("/api/version"), {}));
    expect(after.version).not.toBe(before.version);

    expect((await patchDive(json(`/api/dives/${id}`, "PATCH", { gas: "banana" }), ctx(id))).status).toBe(400);
    expect((await patchDive(json(`/api/dives/${id}`, "PATCH", { tankVolumeL: -1 }), ctx(id))).status).toBe(400);
    expect((await getDive(req("/api/dives/nope"), ctx("nope"))).status).toBe(404);
    expect((await patchDive(json("/api/dives/nope", "PATCH", { buddy: "x" }), ctx("nope"))).status).toBe(404);
  });

  it("keeps the kit, and puts a gear set, the lead, the water and how it felt on a dive", async () => {
    await importSamples(json("/api/import/samples", "POST", {}), {});
    await new TripStore().save({ id: "dahab", name: "Dahab", dives: [{ itemId: "c1", title: "Blue Hole", site: "Blue Hole" }, { itemId: "c2", title: "Canyon" }] });
    const [, empty] = await read(await getKit(req("/api/kit"), {}));
    expect(empty).toMatchObject({ diver: {}, items: [], sets: [], sites: [] });
    expect(empty.siteNames).toContain("Koparki");
    expect(empty.siteNames).toContain("Blue Hole");

    const [status, kit] = await read(
      await putKit(
        json("/api/kit", "PUT", {
          diver: { massKg: 82 },
          items: [{ name: "Wetsuit 7 mm", kind: "suit", suitType: "wetsuit", thicknessMm: 7 }],
          sets: [{ name: "Lake", items: ["Wetsuit 7 mm"], ballastKg: 8 }],
          sites: [{ name: "Koparki", water: "fresh" }],
        }),
        {},
      ),
    );
    expect(status).toBe(200);
    expect(kit.sets[0]).toMatchObject({ id: "lake", itemIds: ["wetsuit-7-mm"] });
    const [, withLead] = await read(await getKit(req("/api/kit"), {}));
    expect(Object.keys(withLead.estimates.lake)).toEqual(["fresh", "brackish", "salt"]);
    expect(withLead.estimates.lake.salt.leadKg).toBeGreaterThan(withLead.estimates.lake.fresh.leadKg);
    expect(Object.keys(withLead.rentalEstimates.lake)).toEqual(["aluminium-11", "steel-12"]);
    expect(withLead.rentalEstimates.lake["aluminium-11"].salt.rentalTank).toBe("aluminium-11");
    expect((await putKit(json("/api/kit", "PUT", { items: [{ name: "Mystery" }] }), {})).status).toBe(400);
    expect((await putKit(json("/api/kit", "PUT", { diver: { massKg: "heavy" } }), {})).status).toBe(400);

    const [, log] = await read(await getDives(req("/api/dives"), {}));
    const id = log.dives[0].id;
    const [ok, saved] = await read(await patchDive(json(`/api/dives/${id}`, "PATCH", { gearSetId: "lake", ballastKg: 8, weighting: "heavy" }), ctx(id)));
    expect(ok).toBe(200);
    expect(saved.details).toEqual({ gearSetId: "lake", ballastKg: 8, weighting: "heavy" });
    expect((await patchDive(json(`/api/dives/${id}`, "PATCH", { gearSetId: "nope" }), ctx(id))).status).toBe(400);
    expect((await patchDive(json(`/api/dives/${id}`, "PATCH", { water: "lava" }), ctx(id))).status).toBe(400);
  });

  it("says when there is no Python database to migrate", async () => {
    const [, status] = await read(await migrateStatus(req("/api/migrate"), {}));
    expect(status).toEqual({ database: path.join(home, "no-such.db"), available: false });
    expect((await migrate(json("/api/migrate", "POST", {}), {})).status).toBe(404);
  });

  it("shows the saved trips, links logged dives to their cards and forgets a trip", async () => {
    expect(await read(await getTrips(req("/api/trips"), {}))).toEqual([200, expect.objectContaining({ trips: [], next: null })]);
    await importSamples(json("/api/import/samples", "POST", {}), {});
    const [, log] = await read(await getDives(req("/api/dives"), {}));
    const dive = log.dives[5]; // 2026-07-11 in Dahab
    const date = dive.start.slice(0, 10);
    await new TripStore().save({
      id: "dahab",
      name: "Dahab",
      dives: [
        { itemId: "c1", title: "Canyon", date, maxDepthM: 30, gas: "EAN32", prepMarkdown: "## Ready" },
        { itemId: "c2", title: "Blue Hole", date },
      ],
    });

    const [, list] = await read(await getTrips(req("/api/trips"), {}));
    expect(list.trips).toEqual([expect.objectContaining({ id: "dahab", when: "past", cards: 2, prepared: 1 })]);
    const [status, trip] = await read(await getTrip(req("/api/trips/dahab"), ctx("dahab")));
    expect(status).toBe(200);
    expect(trip.version).toBe(list.version);
    expect(trip.dives[0]).toMatchObject({ itemId: "c1", prep: { markdown: "## Ready" }, facts: { experience: { dives: 5 } } });
    expect(trip.dives[0].loggedThatDay.map((d: { id: string }) => d.id)).toEqual([dive.id]);

    const link = (body: unknown) => linkDive(json("/api/trips/dahab/dives", "POST", body), ctx("dahab"));
    expect(await read(await link({ itemId: "c1", diveId: dive.id, linked: true }))).toEqual([200, { loggedDiveIds: [dive.id] }]);
    // A dive belongs to one card: linking it to another card moves it.
    expect(await read(await link({ itemId: "c2", diveId: dive.id, linked: true }))).toEqual([200, { loggedDiveIds: [dive.id] }]);
    const [, moved] = await read(await getTrip(req("/api/trips/dahab"), ctx("dahab")));
    expect(moved.dives.map((d: { logged: unknown[] }) => d.logged.length)).toEqual([0, 1]);
    expect(await read(await link({ itemId: "c2", diveId: dive.id, linked: false }))).toEqual([200, { loggedDiveIds: [] }]);
    expect((await link({ itemId: "c9", diveId: dive.id, linked: true })).status).toBe(404);
    expect((await link({ itemId: "c1", diveId: "nope", linked: true })).status).toBe(404);
    expect((await linkDive(json("/api/trips/x/dives", "POST", { itemId: "c1", diveId: dive.id, linked: true }), ctx("x"))).status).toBe(404);

    expect((await getTrip(req("/api/trips/nope"), ctx("nope"))).status).toBe(404);
    expect((await deleteTrip(req("/api/trips/dahab", { method: "DELETE" }), ctx("dahab"))).status).toBe(415);
    expect(await read(await deleteTrip(json("/api/trips/dahab", "DELETE", {}), ctx("dahab")))).toEqual([200, { deleted: true }]);
    expect((await deleteTrip(json("/api/trips/dahab", "DELETE", {}), ctx("dahab"))).status).toBe(404);
  });

  it("shows the dive sites proposed for a trip and lets the diver choose them", async () => {
    const trips = new TripStore();
    await trips.save({ id: "koh-tao", name: "Koh Tao", dives: [{ itemId: "c1", title: "Chumphon Pinnacle morning" }] });
    await trips.update("koh-tao", (p) =>
      proposeSites(p, { name: "Big Blue", lat: 10.095, lng: 99.827 }, [
        { id: "osm-node-1", name: "Chumphon Pinnacle", maxDepthM: 35, why: "Your deepest dives were 30 m." },
        { name: "Twins", why: "An easy first day." },
      ]),
    );
    const [, trip] = await read(await getTrip(req("/api/trips/koh-tao"), ctx("koh-tao")));
    expect(trip.shop).toEqual({ name: "Big Blue", lat: 10.095, lng: 99.827 });
    expect(trip.sites.map((s: { id: string; status: string }) => [s.id, s.status])).toEqual([
      ["osm-node-1", "proposed"],
      ["twins", "proposed"],
    ]);

    const choose = (siteId: string, status: string, trip = "koh-tao") => chooseSite(json(`/api/trips/${trip}/sites`, "POST", { siteId, status }), ctx(trip));
    expect(await read(await choose("osm-node-1", "chosen"))).toEqual([200, { status: "chosen" }]);
    expect(await read(await choose("twins", "dropped"))).toEqual([200, { status: "dropped" }]);
    expect((await trips.get("koh-tao"))!.sites!.map((s) => s.status)).toEqual(["chosen", "dropped"]);
    const [, after] = await read(await getTrip(req("/api/trips/koh-tao"), ctx("koh-tao")));
    expect(after.dives[0].siteInfo).toMatchObject({ name: "Chumphon Pinnacle", maxDepthM: 35, why: "Your deepest dives were 30 m." });
    const [, list] = await read(await getTrips(req("/api/trips"), {}));
    expect(list.trips[0].chosenSites).toEqual([{ id: "osm-node-1", name: "Chumphon Pinnacle", maxDepthM: 35 }]);
    expect((await choose("nope", "chosen")).status).toBe(404);
    expect((await choose("twins", "chosen", "nope")).status).toBe(404);
    expect((await choose("twins", "maybe")).status).toBe(400);
  });

  it("sets a card's dive site and keeps the trip's to-dos", async () => {
    const trips = new TripStore();
    await trips.save({ id: "koh-tao", name: "Koh Tao", dives: [{ itemId: "c1", title: "Best-Of day 1" }], todos: [{ text: "Ask which tanks", itemId: "c1" }] });
    await trips.update("koh-tao", (p) => proposeSites(p, { name: "Big Blue" }, [{ id: "osm-node-1", name: "Chumphon Pinnacle", why: "x" }]));
    const ctxT = ctx("koh-tao");

    expect(await read(await setCard(json("/api/trips/koh-tao/cards", "POST", { itemId: "c1", siteId: "osm-node-1" }), ctxT))).toEqual([200, { siteId: "osm-node-1" }]);
    let [, trip] = await read(await getTrip(req("/api/trips/koh-tao"), ctxT));
    expect(trip.dives[0]).toMatchObject({ siteId: "osm-node-1", siteInfo: { name: "Chumphon Pinnacle" }, openTodos: 1 });
    expect(await read(await setCard(json("/api/trips/koh-tao/cards", "POST", { itemId: "c1", siteId: null }), ctxT))).toEqual([200, { siteId: null }]);
    expect((await setCard(json("/api/trips/koh-tao/cards", "POST", { itemId: "c1", siteId: "nope" }), ctxT)).status).toBe(404);
    expect((await setCard(json("/api/trips/nope/cards", "POST", { itemId: "c1", siteId: null }), ctx("nope"))).status).toBe(404);

    const [, mine] = await read(await addTodo(json("/api/trips/koh-tao/todos", "POST", { text: "Buy an SMB" }), ctxT));
    expect(mine).toMatchObject({ id: "t2", text: "Buy an SMB", by: "diver", done: false });
    expect(await read(await tickTodo(json("/api/trips/koh-tao/todos", "PATCH", { id: "t1", done: true }), ctxT))).toEqual([200, expect.objectContaining({ id: "t1", done: true })]);
    [, trip] = await read(await getTrip(req("/api/trips/koh-tao"), ctxT));
    expect(trip.todos.map((t: { id: string; done: boolean }) => [t.id, t.done])).toEqual([
      ["t1", true],
      ["t2", false],
    ]);
    expect(trip.dives[0].openTodos).toBe(0);
    const [, list] = await read(await getTrips(req("/api/trips"), {}));
    expect(list.trips[0].openTodos).toBe(1);
    expect(await read(await removeTodo(json("/api/trips/koh-tao/todos", "DELETE", { id: "t2" }), ctxT))).toEqual([200, { removed: true }]);
    expect((await tickTodo(json("/api/trips/koh-tao/todos", "PATCH", { id: "t9", done: true }), ctxT)).status).toBe(404);
    expect((await addTodo(json("/api/trips/koh-tao/todos", "POST", { text: "x", itemId: "zz" }), ctxT)).status).toBe(404);
    expect((await addTodo(json("/api/trips/koh-tao/todos", "POST", { text: " " }), ctxT)).status).toBe(400);
    expect((await addTodo(json("/api/trips/nope/todos", "POST", { text: "x" }), ctx("nope"))).status).toBe(404);
  });

  it("exports the whole log as one file for the phone", async () => {
    await importSamples(json("/api/import/samples", "POST", {}), {});
    await new TripStore().save({ id: "dahab", name: "Dahab", dives: [{ itemId: "c1", title: "Canyon" }] });
    const res = await exportLog(req("/api/export"), {});
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="DiveDeck \d{4}-\d{2}-\d{2}\.divedeck\.json"$/);
    const file = await res.json();
    expect(file).toMatchObject({ format: "divedeck/export", version: 1, units: "metric", trips: [expect.objectContaining({ id: "dahab" })] });
    expect(file.dives).toHaveLength(9);
    expect(file.kit.format).toBe("divedeck/kit");
    expect((await exportLog(req("/api/export", { headers: { origin: "https://evil.example" } }), {})).status).toBe(403);
  });

  it("writes the phone's file in DiveDeck's folder on request", async () => {
    await importSamples(json("/api/import/samples", "POST", {}), {});
    const res = await writePhoneFile(json("/api/export", "POST", {}), {});
    expect(res.status).toBe(200);
    const { written } = await res.json();
    expect(written).toBe(path.join(home, "phone", "DiveDeck.divedeck.json"));
    expect(JSON.parse(fs.readFileSync(written, "utf-8")).dives).toHaveLength(9);
  });

  it("only answers requests addressed to localhost", async () => {
    const foreign = new Request(`${URL_BASE}/api/dives`, { headers: { host: "evil.example" } });
    expect((await getDives(foreign, {})).status).toBe(403);
  });
});
