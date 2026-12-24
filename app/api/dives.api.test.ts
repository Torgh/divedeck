import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  DELETE as deleteDive,
  GET as getDive,
  PATCH as patchDive,
} from "./dives/[id]/route";
import { GET as getBin } from "./dives/bin/route";
import { GET as getYear } from "./year/route";
import { POST as fixClock } from "./dives/[id]/clock/route";
import { GET as getToday } from "./dives/today/route";
import {
  DELETE as forgetConditions,
  POST as getConditions,
} from "./dives/[id]/conditions/route";
import { GET as getSites } from "./sites/route";
import { POST as renameSiteApi } from "./sites/rename/route";
import {
  GET as getVersions,
  POST as restoreVersion,
} from "./dives/[id]/history/route";
import {
  DELETE as purgeDive,
  POST as restoreDive,
} from "./dives/bin/[id]/route";
import { GET as getDives, POST as addDive } from "./dives/route";
import { POST as importFiles } from "./import/route";
import { POST as importSamples } from "./import/samples/route";
import { GET as getVersion } from "./version/route";
import {
  req,
  json,
  ctx,
  read,
  upload,
  ROOT,
  tempHomePerTest,
} from "./apiTestKit";

/** The route handlers, called as Next.js calls them, against a temporary data folder: dives. */

const home = tempHomePerTest();

describe("API: dives", () => {
  it("deletes a dive to the bin, restores it with its details, and removes it for good", async () => {
    await importFiles(
      upload([
        {
          name: "sw.uddf",
          data: fs.readFileSync(
            path.join(ROOT, "fixtures", "uddf", "shearwater-style.uddf"),
          ),
        },
      ]),
      {},
    );
    const [, log] = await read(await getDives(req("/api/dives"), {}));
    const id = log.dives[0].id;
    await patchDive(
      json(`/api/dives/${id}`, "PATCH", { site: "Koparki", leaveOut: true }),
      ctx(id),
    );
    expect(
      (await read(await getDives(req("/api/dives"), {})))[1].dives[0].leftOut,
    ).toBe(true);

    const [status, deleted] = await read(
      await deleteDive(req(`/api/dives/${id}`, { method: "DELETE" }), ctx(id)),
    );
    expect([status, deleted]).toMatchObject([200, { deleted: id, days: 30 }]);
    expect(
      (await read(await getDives(req("/api/dives"), {})))[1].dives,
    ).toEqual([]);
    const [, bin] = await read(await getBin(req("/api/dives/bin"), {}));
    expect(bin.dives).toMatchObject([{ id, site: "Koparki" }]);
    expect(
      Date.parse(bin.dives[0].restoreUntil) -
        Date.parse(bin.dives[0].deletedAt),
    ).toBe(30 * 86_400_000);

    await restoreDive(req(`/api/dives/bin/${id}`, { method: "POST" }), ctx(id));
    const [, back] = await read(
      await getDive(req(`/api/dives/${id}`), ctx(id)),
    );
    expect(back.details).toMatchObject({ site: "Koparki", leaveOut: true });
    await patchDive(
      json(`/api/dives/${id}`, "PATCH", { leaveOut: false }),
      ctx(id),
    );
    expect(
      (await read(await getDive(req(`/api/dives/${id}`), ctx(id))))[1].details
        .leaveOut,
    ).toBeUndefined();

    await deleteDive(req(`/api/dives/${id}`, { method: "DELETE" }), ctx(id));
    await purgeDive(req(`/api/dives/bin/${id}`, { method: "DELETE" }), ctx(id));
    expect(
      (await read(await getBin(req("/api/dives/bin"), {})))[1].dives,
    ).toEqual([]);
    expect(fs.readdirSync(path.join(home(), "originals"))).toEqual([]);
    expect(
      (
        await read(
          await deleteDive(
            req(`/api/dives/${id}`, { method: "DELETE" }),
            ctx(id),
          ),
        )
      )[0],
    ).toBe(404);
    expect(
      (
        await read(
          await restoreDive(
            req(`/api/dives/bin/${id}`, { method: "POST" }),
            ctx(id),
          ),
        )
      )[0],
    ).toBe(404);
  });

  it("lists a dive's earlier versions with what is different now, and restores one", async () => {
    await importFiles(
      upload([
        {
          name: "sw.uddf",
          data: fs.readFileSync(
            path.join(ROOT, "fixtures", "uddf", "shearwater-style.uddf"),
          ),
        },
      ]),
      {},
    );
    const id = (await read(await getDives(req("/api/dives"), {})))[1].dives[0]
      .id;
    await patchDive(
      json(`/api/dives/${id}`, "PATCH", { site: "Koparki", buddy: "Ola" }),
      ctx(id),
    );
    await patchDive(
      json(`/api/dives/${id}`, "PATCH", { site: "Zakrzówek" }),
      ctx(id),
    );
    const [, list] = await read(
      await getVersions(req(`/api/dives/${id}/history`), ctx(id)),
    );
    expect(list.versions.map((v: { changed: string[] }) => v.changed)).toEqual([
      ["site"],
      ["site", "buddy"],
    ]);
    await restoreVersion(
      json(`/api/dives/${id}/history`, "POST", {
        replacedAt: list.versions[0].replacedAt,
      }),
      ctx(id),
    );
    expect(
      (await read(await getDive(req(`/api/dives/${id}`), ctx(id))))[1].details,
    ).toMatchObject({ site: "Koparki", buddy: "Ola" });
    expect(
      (
        await read(
          await getVersions(req("/api/dives/nope/history"), ctx("nope")),
        )
      )[0],
    ).toBe(404);
  });

  it("corrects a dive's time when the computer's clock was wrong", async () => {
    const [, added] = await read(await addDive(json("/api/dives", "POST", { start: "2000-01-01T00:10", maxDepthM: 18, durationMin: 50 }), {}));
    const id = (added as { id: string }).id;
    expect((await read(await getDives(req("/api/dives"), {})))[1].clock).toMatchObject([{ id, issue: "reset" }]);
    const move = (minutes: number, dive = id) => fixClock(json(`/api/dives/${dive}/clock`, "POST", { minutes }), ctx(dive));
    expect(await read(await move(60))).toEqual([200, { start: "2000-01-01T01:10:00", clockShiftMin: 60 }]);
    expect((await read(await move(0)))[0]).toBe(400);
    expect((await read(await move(60, "f".repeat(24))))[0]).toBe(404);
  });

  it("ticks the skills practised on a dive, and suggests the stale ones", async () => {
    const [, added] = await read(await addDive(json("/api/dives", "POST", { start: `${new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)}T09:00`, maxDepthM: 18, durationMin: 50 }), {}));
    const id = (added as { id: string }).id;
    expect((await read(await patchDive(json(`/api/dives/${id}`, "PATCH", { drills: ["smb"] }), ctx(id))))[0]).toBe(200);
    expect((await read(await patchDive(json(`/api/dives/${id}`, "PATCH", { drills: ["juggling"] }), ctx(id))))[0]).toBe(400);
    expect((await read(await getDives(req("/api/dives"), {})))[1].drills).toEqual(["hover", "maskClear", "regRecovery"]);
  });

  it("sums up a year of diving", async () => {
    await addDive(json("/api/dives", "POST", { start: "2026-03-02T09:00", maxDepthM: 18, durationMin: 50, site: "Reef" }), {});
    const [, year] = await read(await getYear(req("/api/year"), {}));
    expect(year).toMatchObject({ years: [2026], summary: { year: 2026, dives: 1, newSites: ["Reef"] } });
    expect((await read(await getYear(req("/api/year?year=1999"), {})))[1].summary.dives).toBe(0);
    expect((await read(await getYear(req("/api/year?year=soon"), {})))[0]).toBe(400);
  });

  it("adds a dive by hand, refusing what can't be a dive", async () => {
    const [status, { id }] = await read(
      await addDive(
        json("/api/dives", "POST", {
          start: "2026-07-02T10:30",
          maxDepthM: 18,
          durationMin: 45,
          gas: "EAN32",
          site: "Koparki",
        }),
        {},
      ),
    );
    expect(status).toBe(200);
    const [, dive] = await read(
      await getDive(req(`/api/dives/${id}`), ctx(id)),
    );
    expect(dive.details).toMatchObject({
      site: "Koparki",
      gas: { o2: 0.32, he: 0 },
    });
    expect(dive.findings.map((f: { title: string }) => f.title)).toContain(
      "No profile",
    );
    expect(
      (
        await read(
          await addDive(
            json("/api/dives", "POST", {
              start: "2026-07-02T10:30",
              maxDepthM: 18,
              durationMin: 45,
              gas: "fizzy",
            }),
            {},
          ),
        )
      )[0],
    ).toBe(400);
    expect(
      (
        await read(
          await addDive(
            json("/api/dives", "POST", {
              start: "2026-07-02",
              maxDepthM: 18,
              durationMin: 45,
            }),
            {},
          ),
        )
      )[0],
    ).toBe(400);
  });

  it("lists the dive sites and merges two names of one", async () => {
    for (const site of ["Koparki", "Kamieniołom Koparki"]) {
      await addDive(
        json("/api/dives", "POST", {
          start: site === "Koparki" ? "2026-07-02T10:30" : "2026-07-03T10:30",
          maxDepthM: 18,
          durationMin: 45,
          site,
        }),
        {},
      );
    }
    expect(
      (await read(await getSites(req("/api/sites"), {})))[1].sites,
    ).toHaveLength(2);
    const [, merged] = await read(
      await renameSiteApi(
        json("/api/sites/rename", "POST", {
          from: ["Kamieniołom Koparki"],
          to: "Koparki",
        }),
        {},
      ),
    );
    expect(merged).toEqual({ changed: 1 });
    expect(
      (await read(await getSites(req("/api/sites"), {})))[1].sites,
    ).toMatchObject([{ name: "Koparki", dives: [{}, {}] }]);
    expect(
      (
        await read(
          await renameSiteApi(
            json("/api/sites/rename", "POST", { from: [], to: "x" }),
            {},
          ),
        )
      )[0],
    ).toBe(400);
  });

  it("looks up a dive's weather and forgets it again", async () => {
    vi.stubGlobal("fetch", async (url: string) =>
      Response.json(
        url.includes("geocoding")
          ? { results: [{ latitude: 50.2, longitude: 19.3, name: "Jaworzno" }] }
          : {
              hourly: {
                time: ["2026-07-02T10:00"],
                temperature_2m: [22],
                wind_speed_10m: [9],
              },
            },
      ),
    );
    try {
      const [, { id }] = await read(
        await addDive(
          json("/api/dives", "POST", {
            start: "2026-07-02T10:30",
            maxDepthM: 18,
            durationMin: 45,
            location: "Jaworzno",
          }),
          {},
        ),
      );
      const [status, body] = await read(
        await getConditions(
          json(`/api/dives/${id}/conditions`, "POST", {}),
          ctx(id),
        ),
      );
      expect([status, body.conditions]).toMatchObject([
        200,
        { place: "Jaworzno", airTempC: 22, windKmh: 9 },
      ]);
      await forgetConditions(
        json(`/api/dives/${id}/conditions`, "DELETE", {}),
        ctx(id),
      );
      expect(
        (await read(await getDive(req(`/api/dives/${id}`), ctx(id))))[1].details
          .conditions,
      ).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("saves how a dive went, filters the log by its kind and rates the site", async () => {
    const [, { id }] = await read(
      await addDive(
        json("/api/dives", "POST", {
          start: "2026-07-02T10:30",
          maxDepthM: 18,
          durationMin: 45,
          site: "Koparki",
        }),
        {},
      ),
    );
    const patch = {
      feltTemp: "cold",
      visibilityM: 8,
      current: "light",
      ears: true,
      seasick: false,
      tags: ["boat", "night"],
      siteStars: 4,
      centre: " Nautica ",
      wouldReturn: "yes",
    };
    const [status, saved] = await read(
      await patchDive(json(`/api/dives/${id}`, "PATCH", patch), ctx(id)),
    );
    expect(status).toBe(200);
    expect(saved.details).toMatchObject({
      feltTemp: "cold",
      visibilityM: 8,
      current: "light",
      ears: true,
      tags: ["boat", "night"],
      siteStars: 4,
      centre: "Nautica",
      wouldReturn: "yes",
    });
    expect(saved.details.seasick).toBeUndefined();
    const [, log] = await read(await getDives(req("/api/dives"), {}));
    expect(log.dives[0].tags).toEqual(["boat", "night"]);
    expect(
      (await read(await getSites(req("/api/sites"), {})))[1].sites[0],
    ).toMatchObject({
      stars: 4,
      wouldReturn: { yes: 1, no: 0 },
      centres: ["Nautica"],
    });
    // An empty list clears the tags; a tag that isn't one is refused.
    expect(
      (
        await read(
          await patchDive(
            json(`/api/dives/${id}`, "PATCH", { tags: [] }),
            ctx(id),
          ),
        )
      )[1].details.tags,
    ).toBeUndefined();
    expect(
      (
        await read(
          await patchDive(
            json(`/api/dives/${id}`, "PATCH", { tags: ["moon"] }),
            ctx(id),
          ),
        )
      )[0],
    ).toBe(400);
  });

  it("says when to fly and what the day's dives still miss", async () => {
    await addDive(
      json("/api/dives", "POST", {
        start: "2025-03-02T09:00",
        maxDepthM: 18,
        durationMin: 50,
      }),
      {},
    );
    const [, today] = await read(
      await getToday(req("/api/dives/today?now=2025-03-02T20:00"), {}),
    );
    expect(today).toMatchObject({
      noFly: { flyFrom: "2025-03-02T21:50" },
      streak: { days: 1 },
      toFill: [{ missing: ["lead", "weighting", "warmth"] }],
    });
    expect(
      (await read(await getToday(req("/api/dives/today?now=tonight"), {})))[0],
    ).toBe(400);
  });

  it("saves what was seen and photo links, https only", async () => {
    const [, added] = await read(
      await addDive(
        json("/api/dives", "POST", {
          start: "2025-03-02T09:00",
          maxDepthM: 18,
          durationMin: 50,
          site: "Reef",
        }),
        {},
      ),
    );
    const id = (added as { id: string }).id;
    const patch = (body: object) =>
      patchDive(json(`/api/dives/${id}`, "PATCH", body), ctx(id));
    expect(
      (
        await read(
          await patch({
            marineLife: ["Turtle", "turtle"],
            photos: [{ url: "https://photos.example/1" }],
          }),
        )
      )[0],
    ).toBe(200);
    expect(
      (
        await read(
          await patch({ photos: [{ url: "http://photos.example/1" }] }),
        )
      )[0],
    ).toBe(400);
    const [, sites] = await read(await getSites(req("/api/sites"), {}));
    expect(
      (sites as { sites: { life: unknown; photos: unknown[] }[] }).sites[0],
    ).toMatchObject({
      life: [{ name: "Turtle", dives: 1 }],
      photos: [{ url: "https://photos.example/1" }],
    });
  });

  it("shows a dive and saves its details, which changes the log's version", async () => {
    await importSamples(json("/api/import/samples", "POST", {}), {});
    const [, log] = await read(await getDives(req("/api/dives"), {}));
    const id = log.dives[0].id;
    const [, dive] = await read(
      await getDive(req(`/api/dives/${id}`), ctx(id)),
    );
    expect(dive).toMatchObject({
      id,
      seq: 1,
      total: 9,
      dive: { site: "Koparki" },
    });

    const [, before] = await read(await getVersion(req("/api/version"), {}));
    const [status, saved] = await read(
      await patchDive(
        json(`/api/dives/${id}`, "PATCH", {
          buddy: "Ola",
          gas: "EAN32",
          tankVolumeL: 15,
        }),
        ctx(id),
      ),
    );
    expect(status).toBe(200);
    expect(saved.details).toEqual({
      buddy: "Ola",
      gas: { o2: 0.32, he: 0 },
      tankVolumeL: 15,
    });
    const [, after] = await read(await getVersion(req("/api/version"), {}));
    expect(after.version).not.toBe(before.version);

    expect(
      (
        await patchDive(
          json(`/api/dives/${id}`, "PATCH", { gas: "banana" }),
          ctx(id),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await patchDive(
          json(`/api/dives/${id}`, "PATCH", { tankVolumeL: -1 }),
          ctx(id),
        )
      ).status,
    ).toBe(400);
    expect((await getDive(req("/api/dives/nope"), ctx("nope"))).status).toBe(
      404,
    );
    expect(
      (
        await patchDive(
          json("/api/dives/nope", "PATCH", { buddy: "x" }),
          ctx("nope"),
        )
      ).status,
    ).toBe(404);
  });

  it("asks before adding a dive at the time of another", async () => {
    const dive = { start: "2001-05-02T10:30", maxDepthM: 18, durationMin: 45 };
    expect((await read(await addDive(json("/api/dives", "POST", dive), {})))[0]).toBe(200);
    const [status, body] = await read(await addDive(json("/api/dives", "POST", { ...dive, start: "2001-05-02T10:50" }), {}));
    expect([status, body.error]).toEqual([409, expect.stringMatching(/^There is a dive at that time already: #\d+\.$/)]);
    expect((await read(await addDive(json("/api/dives", "POST", { ...dive, anyway: true }), {})))[0]).toBe(200);
  });

  it("gives a dive as a template, and logs a similar one with its place, lead and water", async () => {
    const first = { start: "2001-06-01T10:00", maxDepthM: 20, durationMin: 40, site: "Hańcza", buddy: "Ola", tankVolumeL: 15, startBar: 210, endBar: 80, gas: "EAN32", water: "fresh", centre: "Baza" };
    const [, { id }] = await read(await addDive(json("/api/dives", "POST", first), {}));
    const [, { template }] = await read(await getDive(req(`/api/dives/${id}`), ctx(id)));
    expect(template).toEqual({ form: { site: "Hańcza", buddy: "Ola", tankVolumeL: "15", startBar: "210", gas: "EAN32" }, extra: { water: "fresh", centre: "Baza" } });
    const [status, made] = await read(await addDive(json("/api/dives", "POST", { ...template.extra, start: "2001-06-02T10:00", maxDepthM: 12, durationMin: 30 }), {}));
    expect(status).toBe(200);
    const [, copy] = await read(await getDive(req(`/api/dives/${made.id}`), ctx(made.id)));
    expect(copy.details).toMatchObject({ water: "fresh", centre: "Baza" });
    expect((await addDive(json("/api/dives", "POST", { ...first, start: "2001-06-03T10:00", gearSetId: "nope" }), {})).status).toBe(400);
  });
});
