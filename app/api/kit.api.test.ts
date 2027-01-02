import { describe, expect, it } from "vitest";
import { GET as getDive, PATCH as patchDive } from "./dives/[id]/route";
import { GET as getLogbook } from "./logbook/route";
import { GET as getDives, POST as addDive } from "./dives/route";
import { GET as getKit, PUT as putKit } from "./kit/route";
import { POST as importSamples } from "./import/samples/route";
import { TripStore } from "../../lib/server/tripStore";
import { req, json, ctx, read, tempHomePerTest } from "./apiTestKit";

/** The route handlers, called as Next.js calls them, against a temporary data folder: the kit and the logbook. */

tempHomePerTest();

describe("API: the kit and the logbook", () => {
  it("keeps the cards and dives before DiveDeck, and warns on a dive past them", async () => {
    await putKit(
      json("/api/kit", "PUT", {
        diver: { name: "Ola", divesBefore: 40 },
        certs: [{ level: "aow", agency: "PADI" }],
      }),
      {},
    );
    const [, { id }] = await read(
      await addDive(
        json("/api/dives", "POST", {
          start: "2026-09-25T20:29",
          maxDepthM: 39.2,
          durationMin: 33,
          centre: "x",
        }),
        {},
      ),
    );
    const [, book] = await read(await getLogbook(req("/api/logbook"), {}));
    expect(book).toMatchObject({
      name: "Ola",
      limit: { maxDepthM: 30 },
      experience: { logged: 1, before: 40, total: 41 },
      dives: [{ seq: 1, overall: 41, maxDepthM: 39.2, manual: true }],
    });
    expect(
      (await read(await getDive(req(`/api/dives/${id}`), ctx(id))))[1].pastCert,
    ).toMatchObject({ maxDepthM: 30, cert: { agency: "PADI" } });
  });

  it("fills the dive centre's card in with the set for the next trip", async () => {
    await putKit(json("/api/kit", "PUT", { sets: [{ name: "Lake", items: [], water: "fresh", forNewDives: true }, { name: "Sea", items: [], water: "salt" }] }), {});
    const set = async () => (await read(await getLogbook(req("/api/logbook"), {})))[1].tripSetId;
    expect(await set()).toBeNull();
    await new TripStore().save({ id: "sea", name: "Dahab", startDate: "2099-05-01", dives: [{ itemId: "c", title: "Reef", date: "2099-05-01" }] });
    const [, kit] = await read(await getKit(req("/api/kit"), {}));
    expect(await set()).toBe(kit.sets.find((s: { name: string }) => s.name === "Sea").id);
  });

  it("keeps the kit, and puts a gear set, the lead, the water and how it felt on a dive", async () => {
    await importSamples(json("/api/import/samples", "POST", {}), {});
    await new TripStore().save({
      id: "dahab",
      name: "Dahab",
      dives: [
        { itemId: "c1", title: "Blue Hole", site: "Blue Hole" },
        { itemId: "c2", title: "Canyon" },
      ],
    });
    const [, empty] = await read(await getKit(req("/api/kit"), {}));
    expect(empty).toMatchObject({ diver: {}, items: [], sets: [], sites: [] });
    expect(empty.siteNames).toContain("Koparki");
    expect(empty.siteNames).toContain("Blue Hole");

    const [status, kit] = await read(
      await putKit(
        json("/api/kit", "PUT", {
          diver: { massKg: 82 },
          items: [
            {
              name: "Wetsuit 7 mm",
              kind: "suit",
              suitType: "wetsuit",
              thicknessMm: 7,
            },
          ],
          sets: [{ name: "Lake", items: ["Wetsuit 7 mm"], ballastKg: 8 }],
          sites: [{ name: "Koparki", water: "fresh" }],
        }),
        {},
      ),
    );
    expect(status).toBe(200);
    expect(kit.sets[0]).toMatchObject({
      id: "lake",
      itemIds: ["wetsuit-7-mm"],
    });
    const [, withLead] = await read(await getKit(req("/api/kit"), {}));
    expect(Object.keys(withLead.estimates.lake)).toEqual([
      "fresh",
      "brackish",
      "salt",
    ]);
    expect(withLead.estimates.lake.salt.leadKg).toBeGreaterThan(
      withLead.estimates.lake.fresh.leadKg,
    );
    expect(Object.keys(withLead.rentalEstimates.lake)).toEqual([
      "aluminium-11",
      "steel-12",
    ]);
    expect(withLead.rentalEstimates.lake["aluminium-11"].salt.rentalTank).toBe(
      "aluminium-11",
    );
    expect(
      (
        await putKit(
          json("/api/kit", "PUT", { items: [{ name: "Mystery" }] }),
          {},
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await putKit(
          json("/api/kit", "PUT", { diver: { massKg: "heavy" } }),
          {},
        )
      ).status,
    ).toBe(400);

    const [, log] = await read(await getDives(req("/api/dives"), {}));
    const id = log.dives[0].id;
    const [ok, saved] = await read(
      await patchDive(
        json(`/api/dives/${id}`, "PATCH", {
          gearSetId: "lake",
          ballastKg: 8,
          weighting: "heavy",
        }),
        ctx(id),
      ),
    );
    expect(ok).toBe(200);
    expect(saved.details).toEqual({
      gearSetId: "lake",
      ballastKg: 8,
      weighting: "heavy",
    });
    expect(
      (
        await patchDive(
          json(`/api/dives/${id}`, "PATCH", { gearSetId: "nope" }),
          ctx(id),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await patchDive(
          json(`/api/dives/${id}`, "PATCH", { water: "lava" }),
          ctx(id),
        )
      ).status,
    ).toBe(400);
  });
});
