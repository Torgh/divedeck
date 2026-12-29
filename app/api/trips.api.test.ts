import { describe, expect, it } from "vitest";
import { GET as getReady } from "./trips/[id]/ready/route";
import { PUT as putGear } from "./trips/[id]/gear/route";
import { PUT as putPlan } from "./trips/[id]/plan/route";
import { PUT as putPacked } from "./trips/[id]/packed/route";
import { GET as getDives } from "./dives/route";
import { PUT as putKit } from "./kit/route";
import { POST as importSamples } from "./import/samples/route";
import { POST as linkDive } from "./trips/[id]/dives/route";
import { POST as chooseSite } from "./trips/[id]/sites/route";
import { POST as setCard } from "./trips/[id]/cards/route";
import {
  DELETE as removeTodo,
  PATCH as tickTodo,
  POST as addTodo,
} from "./trips/[id]/todos/route";
import { DELETE as deleteTrip, GET as getTrip, PUT as putTrip } from "./trips/[id]/route";
import { GET as getTrips, POST as addTrip } from "./trips/route";
import { KitStore } from "../../lib/server/kitStore";
import { TripStore } from "../../lib/server/tripStore";
import { proposeSites } from "../../lib/trip";
import { req, json, ctx, read, tempHomePerTest } from "./apiTestKit";

/** The route handlers, called as Next.js calls them, against a temporary data folder: trips. */

tempHomePerTest();

describe("API: trips", () => {
  it("adds a trip without TripDeck, and changes only such a trip", async () => {
    const [status, { id }] = await read(await addTrip(json("/api/trips", "POST", { name: "Hel", dives: [{ site: "Wreck", maxDepthM: 27 }] }), {}));
    expect(status).toBe(200);
    const [, trip] = await read(await getTrip(req(`/api/trips/${id}`), ctx(id)));
    expect(trip).toMatchObject({ own: true, name: "Hel", dives: [{ site: "Wreck" }] });
    const body = { name: "Hel in May", dives: [{ itemId: trip.dives[0].itemId, site: "Wreck" }] };
    expect(await read(await putTrip(json(`/api/trips/${id}`, "PUT", body), ctx(id)))).toEqual([200, { id }]);
    expect((await read(await getTrip(req(`/api/trips/${id}`), ctx(id))))[1]).toMatchObject({ name: "Hel in May", dives: [{ itemId: trip.dives[0].itemId }] });
    await new TripStore().save({ id: "egypt", name: "Egypt", dives: [] });
    expect((await read(await putTrip(json("/api/trips/egypt", "PUT", body), ctx("egypt"))))[0]).toBe(400);
    expect((await read(await putTrip(json("/api/trips/nope", "PUT", body), ctx("nope"))))[0]).toBe(404);
    expect((await read(await addTrip(json("/api/trips", "POST", { name: " ", dives: [] }), {})))[0]).toBe(400);
  });

  it("takes a trip's dives from TripDeck and keeps what DiveDeck added", async () => {
    const send = async (body: object, id = "egypt") => read(await putPlan(json(`/api/trips/${id}/plan`, "PUT", body), ctx(id)));
    const card = { itemId: "c1", title: "Blue Hole", day: 2, date: "2027-03-02", startTime: "09:00", gas: "nitrox", dives: 2 };
    const plan = { name: "Egypt", startDate: "2027-03-01", flights: [{ date: "2027-03-08", time: "14:00" }], dives: [card] };
    expect(await send(plan)).toEqual([200, { id: "egypt" }]);
    await new TripStore().save({ id: "egypt", name: "Egypt", dives: [{ ...card, site: "Blue Hole", gas: "EAN32", maxDepthM: 30, prepMarkdown: "Go slowly.", verdict: "ready", verdictSummary: "Fine" }] });

    // TripDeck moved the card; it knows neither the mix nor the depth.
    await send({ ...plan, dives: [{ ...card, date: "2027-03-03", day: 3 }] });
    expect((await new TripStore().get("egypt"))!.dives).toEqual([
      expect.objectContaining({ date: "2027-03-03", site: "Blue Hole", gas: "EAN32", maxDepthM: 30, prep: expect.objectContaining({ markdown: "Go slowly." }), verdict: expect.objectContaining({ status: "ready" }) }),
    ]);
    // Air now: the old mix would be wrong.
    await send({ ...plan, dives: [{ ...card, gas: "air" }] });
    expect((await new TripStore().get("egypt"))!.dives[0].gas).toBe("air");

    // A card with logged dives stays when it leaves the trip; one without goes.
    await new TripStore().update("egypt", (p) => void (p.dives[0].loggedDiveIds = ["d1"]));
    await send({ ...plan, dives: [{ ...card, itemId: "c2", title: "Canyon" }] });
    expect((await new TripStore().get("egypt"))!.dives.map((d) => [d.itemId, d.loggedDiveIds]).sort()).toEqual([["c1", ["d1"]], ["c2", []]]);
    await send({ ...plan, dives: [] });
    expect((await new TripStore().get("egypt"))!.dives.map((d) => d.itemId)).toEqual(["c1"]);
  });

  it("does not let TripDeck change a trip added here, and refuses what is no plan", async () => {
    const [, { id }] = await read(await addTrip(json("/api/trips", "POST", { name: "Hel", dives: [{ site: "Wreck" }] }), {}));
    const plan = { name: "Other", flights: [], dives: [] };
    expect((await read(await putPlan(json(`/api/trips/${id}/plan`, "PUT", plan), ctx(id))))[0]).toBe(409);
    expect((await read(await putPlan(json("/api/trips/x/plan", "PUT", { name: "Egypt" }), ctx("x"))))[0]).toBe(400);
    expect((await read(await putPlan(json("/api/trips/x/plan", "PUT", plan), ctx("../x"))))[0]).toBe(400);
    expect((await read(await putPlan(json("/api/trips/x/plan", "PUT", { ...plan, dives: [{ itemId: "a", title: "A", date: "tomorrow" }] }), ctx("x"))))[0]).toBe(400);
  });

  it("keeps the packing list's ticks on the trip", async () => {
    await new TripStore().save({ id: "egypt", name: "Egypt", dives: [] });
    const tick = (body: object, id = "egypt") => putPacked(json(`/api/trips/${id}/packed`, "PUT", body), ctx(id));
    expect(await read(await tick({ key: "set:Fins", done: true }))).toEqual([200, { packed: ["set:Fins"] }]);
    expect(await read(await tick({ key: "set:Fins", done: false }))).toEqual([200, { packed: [] }]);
    expect((await read(await tick({ key: "set:Fins", done: true }, "nope")))[0]).toBe(404);
    expect((await read(await tick({ key: "" })))[0]).toBe(400);
  });

  it("keeps the gear set and the water chosen for the trip, until they are put back to the usual", async () => {
    await new TripStore().save({ id: "egypt", name: "Egypt", dives: [] });
    await putKit(json("/api/kit", "PUT", { items: [{ name: "Shorty", kind: "suit" }], sets: [{ name: "Warm water", items: ["Shorty"] }] }), {});
    const choose = async (body: object, id = "egypt") => read(await putGear(json(`/api/trips/${id}/gear`, "PUT", body), ctx(id)));
    const saved = async () => {
      const { gearSetId, water } = (await new TripStore().get("egypt"))!;
      return { gearSetId, water };
    };
    const [{ id: gearSetId }] = (await new KitStore().get()).sets;

    expect(await choose({ gearSetId, water: "salt" })).toEqual([200, { gearSetId, water: "salt" }]);
    expect(await saved()).toEqual({ gearSetId, water: "salt" });
    // Only what is sent changes.
    expect(await choose({ water: "fresh" })).toEqual([200, { gearSetId, water: "fresh" }]);
    expect(await choose({ gearSetId: null })).toEqual([200, { gearSetId: null, water: "fresh" }]);
    expect(await choose({ water: null })).toEqual([200, { gearSetId: null, water: null }]);

    expect((await choose({ gearSetId: "nope" }))[0]).toBe(400);
    expect((await choose({ water: "lava" }))[0]).toBe(400);
    expect((await choose({ water: "salt" }, "nope"))[0]).toBe(404);
    expect(await saved()).toEqual({ gearSetId: undefined, water: undefined });
  });

  it("says what to sort out before a trip", async () => {
    await new TripStore().save({
      id: "egypt",
      name: "Egypt",
      dives: [
        { itemId: "c1", title: "Night dive", date: "2027-03-02", gas: "EAN32" },
      ],
    });
    await putKit(
      json("/api/kit", "PUT", {
        items: [{ name: "Wetsuit", kind: "suit", thicknessMm: 5 }],
        documents: [{ kind: "insurance", expires: "2027-03-01" }],
      }),
      {},
    );
    const [, ready] = await read(
      await getReady(req("/api/trips/egypt/ready?water=26"), ctx("egypt")),
    );
    expect(ready).toMatchObject({
      end: "2027-03-02",
      documents: [{ status: "expiresDuringTrip" }],
      missing: ["nitroxCard"],
      suits: [{ verdict: "fits" }],
      emergency: null,
    });
    expect(
      (
        await read(
          await getReady(req("/api/trips/egypt/ready?water=hot"), ctx("egypt")),
        )
      )[0],
    ).toBe(400);
    expect(
      (
        await read(await getReady(req("/api/trips/nope/ready"), ctx("nope")))
      )[0],
    ).toBe(404);
  });

  it("shows the saved trips, links logged dives to their cards and forgets a trip", async () => {
    expect(await read(await getTrips(req("/api/trips"), {}))).toEqual([
      200,
      expect.objectContaining({ trips: [], next: null }),
    ]);
    await importSamples(json("/api/import/samples", "POST", {}), {});
    const [, log] = await read(await getDives(req("/api/dives"), {}));
    const dive = log.dives[5]; // 2026-07-11 in Dahab
    const date = dive.start.slice(0, 10);
    await new TripStore().save({
      id: "dahab",
      name: "Dahab",
      dives: [
        {
          itemId: "c1",
          title: "Canyon",
          date,
          maxDepthM: 30,
          gas: "EAN32",
          prepMarkdown: "## Ready",
        },
        { itemId: "c2", title: "Blue Hole", date },
      ],
    });

    const [, list] = await read(await getTrips(req("/api/trips"), {}));
    expect(list.trips).toEqual([
      expect.objectContaining({
        id: "dahab",
        when: "past",
        cards: 2,
        prepared: 1,
      }),
    ]);
    const [status, trip] = await read(
      await getTrip(req("/api/trips/dahab"), ctx("dahab")),
    );
    expect(status).toBe(200);
    expect(trip.version).toBe(list.version);
    expect(trip.dives[0]).toMatchObject({
      itemId: "c1",
      prep: { markdown: "## Ready" },
      facts: { experience: { dives: 5 } },
    });
    expect(
      trip.dives[0].loggedThatDay.map((d: { id: string }) => d.id),
    ).toEqual([dive.id]);

    const link = (body: unknown) =>
      linkDive(json("/api/trips/dahab/dives", "POST", body), ctx("dahab"));
    expect(
      await read(await link({ itemId: "c1", diveId: dive.id, linked: true })),
    ).toEqual([200, { loggedDiveIds: [dive.id] }]);
    // A dive belongs to one card: linking it to another card moves it.
    expect(
      await read(await link({ itemId: "c2", diveId: dive.id, linked: true })),
    ).toEqual([200, { loggedDiveIds: [dive.id] }]);
    const [, moved] = await read(
      await getTrip(req("/api/trips/dahab"), ctx("dahab")),
    );
    expect(
      moved.dives.map((d: { logged: unknown[] }) => d.logged.length),
    ).toEqual([0, 1]);
    expect(
      await read(await link({ itemId: "c2", diveId: dive.id, linked: false })),
    ).toEqual([200, { loggedDiveIds: [] }]);
    expect(
      (await link({ itemId: "c9", diveId: dive.id, linked: true })).status,
    ).toBe(404);
    expect(
      (await link({ itemId: "c1", diveId: "nope", linked: true })).status,
    ).toBe(404);
    expect(
      (
        await linkDive(
          json("/api/trips/x/dives", "POST", {
            itemId: "c1",
            diveId: dive.id,
            linked: true,
          }),
          ctx("x"),
        )
      ).status,
    ).toBe(404);

    expect((await getTrip(req("/api/trips/nope"), ctx("nope"))).status).toBe(
      404,
    );
    expect(
      (
        await deleteTrip(
          req("/api/trips/dahab", { method: "DELETE" }),
          ctx("dahab"),
        )
      ).status,
    ).toBe(415);
    expect(
      await read(
        await deleteTrip(json("/api/trips/dahab", "DELETE", {}), ctx("dahab")),
      ),
    ).toEqual([200, { deleted: true }]);
    expect(
      (await deleteTrip(json("/api/trips/dahab", "DELETE", {}), ctx("dahab")))
        .status,
    ).toBe(404);
  });

  it("shows the dive sites proposed for a trip and lets the diver choose them", async () => {
    const trips = new TripStore();
    await trips.save({
      id: "koh-tao",
      name: "Koh Tao",
      dives: [{ itemId: "c1", title: "Chumphon Pinnacle morning" }],
    });
    await trips.update("koh-tao", (p) =>
      proposeSites(p, { name: "Big Blue", lat: 10.095, lng: 99.827 }, [
        {
          id: "osm-node-1",
          name: "Chumphon Pinnacle",
          maxDepthM: 35,
          why: "Your deepest dives were 30 m.",
        },
        { name: "Twins", why: "An easy first day." },
      ]),
    );
    const [, trip] = await read(
      await getTrip(req("/api/trips/koh-tao"), ctx("koh-tao")),
    );
    expect(trip.shop).toEqual({ name: "Big Blue", lat: 10.095, lng: 99.827 });
    expect(
      trip.sites.map((s: { id: string; status: string }) => [s.id, s.status]),
    ).toEqual([
      ["osm-node-1", "proposed"],
      ["twins", "proposed"],
    ]);

    const choose = (siteId: string, status: string, trip = "koh-tao") =>
      chooseSite(
        json(`/api/trips/${trip}/sites`, "POST", { siteId, status }),
        ctx(trip),
      );
    expect(await read(await choose("osm-node-1", "chosen"))).toEqual([
      200,
      { status: "chosen" },
    ]);
    expect(await read(await choose("twins", "dropped"))).toEqual([
      200,
      { status: "dropped" },
    ]);
    expect((await trips.get("koh-tao"))!.sites!.map((s) => s.status)).toEqual([
      "chosen",
      "dropped",
    ]);
    const [, after] = await read(
      await getTrip(req("/api/trips/koh-tao"), ctx("koh-tao")),
    );
    expect(after.dives[0].siteInfo).toMatchObject({
      name: "Chumphon Pinnacle",
      maxDepthM: 35,
      why: "Your deepest dives were 30 m.",
    });
    const [, list] = await read(await getTrips(req("/api/trips"), {}));
    expect(list.trips[0].chosenSites).toEqual([
      { id: "osm-node-1", name: "Chumphon Pinnacle", maxDepthM: 35 },
    ]);
    expect((await choose("nope", "chosen")).status).toBe(404);
    expect((await choose("twins", "chosen", "nope")).status).toBe(404);
    expect((await choose("twins", "maybe")).status).toBe(400);
  });

  it("sets a card's dive site and keeps the trip's to-dos", async () => {
    const trips = new TripStore();
    await trips.save({
      id: "koh-tao",
      name: "Koh Tao",
      dives: [{ itemId: "c1", title: "Best-Of day 1" }],
      todos: [{ text: "Ask which tanks", itemId: "c1" }],
    });
    await trips.update("koh-tao", (p) =>
      proposeSites(p, { name: "Big Blue" }, [
        { id: "osm-node-1", name: "Chumphon Pinnacle", why: "x" },
      ]),
    );
    const ctxT = ctx("koh-tao");

    expect(
      await read(
        await setCard(
          json("/api/trips/koh-tao/cards", "POST", {
            itemId: "c1",
            siteId: "osm-node-1",
          }),
          ctxT,
        ),
      ),
    ).toEqual([200, { siteId: "osm-node-1" }]);
    let [, trip] = await read(await getTrip(req("/api/trips/koh-tao"), ctxT));
    expect(trip.dives[0]).toMatchObject({
      siteId: "osm-node-1",
      siteInfo: { name: "Chumphon Pinnacle" },
      openTodos: 1,
    });
    expect(
      await read(
        await setCard(
          json("/api/trips/koh-tao/cards", "POST", {
            itemId: "c1",
            siteId: null,
          }),
          ctxT,
        ),
      ),
    ).toEqual([200, { siteId: null }]);
    expect(
      (
        await setCard(
          json("/api/trips/koh-tao/cards", "POST", {
            itemId: "c1",
            siteId: "nope",
          }),
          ctxT,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await setCard(
          json("/api/trips/nope/cards", "POST", { itemId: "c1", siteId: null }),
          ctx("nope"),
        )
      ).status,
    ).toBe(404);

    const [, mine] = await read(
      await addTodo(
        json("/api/trips/koh-tao/todos", "POST", { text: "Buy an SMB" }),
        ctxT,
      ),
    );
    expect(mine).toMatchObject({
      id: "t2",
      text: "Buy an SMB",
      by: "diver",
      done: false,
    });
    expect(
      await read(
        await tickTodo(
          json("/api/trips/koh-tao/todos", "PATCH", { id: "t1", done: true }),
          ctxT,
        ),
      ),
    ).toEqual([200, expect.objectContaining({ id: "t1", done: true })]);
    [, trip] = await read(await getTrip(req("/api/trips/koh-tao"), ctxT));
    expect(
      trip.todos.map((t: { id: string; done: boolean }) => [t.id, t.done]),
    ).toEqual([
      ["t1", true],
      ["t2", false],
    ]);
    expect(trip.dives[0].openTodos).toBe(0);
    const [, list] = await read(await getTrips(req("/api/trips"), {}));
    expect(list.trips[0].openTodos).toBe(1);
    expect(
      await read(
        await removeTodo(
          json("/api/trips/koh-tao/todos", "DELETE", { id: "t2" }),
          ctxT,
        ),
      ),
    ).toEqual([200, { removed: true }]);
    expect(
      (
        await tickTodo(
          json("/api/trips/koh-tao/todos", "PATCH", { id: "t9", done: true }),
          ctxT,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await addTodo(
          json("/api/trips/koh-tao/todos", "POST", { text: "x", itemId: "zz" }),
          ctxT,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await addTodo(
          json("/api/trips/koh-tao/todos", "POST", { text: " " }),
          ctxT,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await addTodo(
          json("/api/trips/nope/todos", "POST", { text: "x" }),
          ctx("nope"),
        )
      ).status,
    ).toBe(404);
  });
});
