import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildExport, type DiveDeckExport, noExportYet, readExport } from "../exportFile";
import { manualDive } from "../manualDive";
import { mergeChange, type PhoneChange, readChanges } from "../phoneChanges";
import { type PhoneDives, phoneFile } from "../phoneDives";
import { noEdits, withDetailsChange } from "../phoneEdits";
import { PhoneLog } from "../phoneLog";
import { baseOf, emptyState, fromOldEdits, packForPc, type PhoneState, readState, takeNewer } from "../phoneSync";
import { addTodo, type TripPlan } from "../trip";
import { activeBackend } from "./backends";
import { DiveStore } from "./diveStore";
import { KitStore } from "./kitStore";
import { takenFromPhone } from "./phoneChanges";
import { importUpload } from "./phoneImport";
import { TripStore } from "./tripStore";
import { ROOT, tempHomePerTest } from "../../app/api/apiTestKit";

const SPRING = new Uint8Array(fs.readFileSync(path.join(ROOT, "examples", "spring-2026.uddf")));
tempHomePerTest();

/** The clock stands still but for these ticks: what the test does next is always later than what it did before. */
const tick = async () => {
  vi.setSystemTime(Date.now() + 1);
  const now = new Date().toISOString();
  vi.setSystemTime(Date.now() + 1);
  return now;
};
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"] }));
afterEach(() => void vi.useRealTimers());

/** A phone as the app keeps it, with the web app's stores on its log. */
class Phone {
  state: PhoneState = emptyState();
  pc!: DiveDeckExport;
  log = new PhoneLog({}, async () => {
    this.state = { ...this.state, changes: this.log.changes() };
  });
  get dives() {
    return new DiveStore(this.log);
  }
  get trips() {
    return new TripStore(this.log);
  }
  get kit() {
    return new KitStore(this.log);
  }
  open(pc: DiveDeckExport, state: PhoneState) {
    this.pc = pc;
    this.log.open(baseOf(pc, state.files), state.changes, state.sent);
    this.state = { ...state, changes: this.log.changes() };
  }
  take(json: string) {
    const next = readExport(JSON.parse(json));
    this.open(next, takeNewer(this.state, next));
  }
  async pack(): Promise<string> {
    const packed = packForPc(this.state, this.pc, await tick());
    this.state = packed.state;
    this.log.noteSent(packed.state.sent);
    await tick();
    return JSON.stringify(packed.file);
  }
}

const pcExport = async () => {
  await tick();
  const [dives, trips, kit, fromPhoneAt] = [await new DiveStore().list(), await new TripStore().list(), await new KitStore().get(), await takenFromPhone(activeBackend())];
  return JSON.stringify(buildExport({ dives, trips, kit, units: "metric", fromPhoneAt }, await tick()));
};
const pcTakes = (sent: string) => importUpload("from-phone.divedeck.json", new TextEncoder().encode(sent));

let phone: Phone;
let first: string;

beforeEach(async () => {
  first = (await new DiveStore().importFile("spring.uddf", SPRING)).added[0];
  await new TripStore().save({ id: "dahab", name: "Dahab", dives: [] });
  await new TripStore().update("dahab", (p) => void addTodo(p, "Ask about nitrox", undefined, new Date().toISOString()));
  await new KitStore().update({ items: [{ name: "Fins", kind: "fins" }] });
  phone = new Phone();
  phone.take(await pcExport());
});

describe("the log changed on the phone and on the PC", () => {
  it("starts with nothing to send", () => {
    expect(phone.state).toEqual(emptyState());
  });

  it("comes together with both sides' changes, and nothing is left waiting", async () => {
    await phone.dives.updateDetails(first, { site: "Koparki", buddy: "Ola" });
    await phone.trips.update("dahab", (p) => void (p.todos![0].done = true));
    await phone.kit.update({ diver: { massKg: 80 } });
    await new DiveStore().updateDetails(first, { notes: "from the PC" });
    await new TripStore().update("dahab", (p) => void (p.packed = ["set:Fins"]));
    expect(phone.state.changes.map((c) => c.kind).sort()).toEqual(["dive", "kit", "trip"]);

    const lines = await pcTakes(await phone.pack());
    expect(lines).toEqual([expect.objectContaining({ dives: 1, trips: 1, kit: true, skipped: [] })]);
    const details = { site: "Koparki", buddy: "Ola", notes: "from the PC" };
    expect((await new DiveStore().get(first))!.details).toEqual(details);
    const trip = (await new TripStore().get("dahab"))!;
    expect(trip.todos![0].done).toBe(true);
    expect(trip.packed).toEqual(["set:Fins"]);
    expect((await new KitStore().get()).items).toHaveLength(1);

    phone.take(await pcExport());
    expect(phone.state).toEqual(emptyState());
    expect((await phone.dives.get(first))!.details).toEqual(details);
  });

  it("keeps a change made on the phone after sending, and one the PC never got", async () => {
    await phone.dives.updateDetails(first, { site: "Koparki" });
    const sent = await phone.pack();
    await phone.dives.updateDetails(first, { site: "Zakrzówek" });
    await pcTakes(sent);
    phone.take(await pcExport());
    expect(phone.state.changes).toHaveLength(1);
    expect((await phone.dives.get(first))!.details.site).toBe("Zakrzówek");
    await pcTakes(await phone.pack());
    expect((await new DiveStore().get(first))!.details.site).toBe("Zakrzówek");

    await phone.dives.updateDetails(first, { buddy: "Jan" });
    phone.take(await pcExport());
    expect((await phone.dives.get(first))!.details).toEqual({ site: "Zakrzówek", buddy: "Jan" });
  });

  it("takes a debrief saved on the phone, and keeps it there when the PC's file comes back", async () => {
    await phone.dives.updateDetails(first, { buddy: "Ola" });
    expect(JSON.parse(await phone.pack()).version).toBe(3);
    await phone.dives.saveReview(first, "## Went well\nFrom Claude");
    // An older DiveDeck would drop the debrief without a word: it refuses this version instead.
    const sent = await phone.pack();
    expect(JSON.parse(sent).version).toBe(4);
    await pcTakes(sent);
    const there = (await new DiveStore().get(first))!;
    expect(there.review?.markdown).toContain("From Claude");
    expect(there.details.buddy).toBe("Ola");
    phone.take(await pcExport());
    expect(phone.state).toEqual(emptyState());
    expect((await phone.dives.get(first))!.review?.markdown).toContain("From Claude");
  });

  it("keeps the companion's new debrief when the phone changed something else", async () => {
    await new DiveStore().saveReview(first, "old");
    phone.take(await pcExport());
    await new DiveStore().saveReview(first, "new");
    await tick();
    await phone.dives.updateDetails(first, { site: "Koparki" });
    await pcTakes(await phone.pack());
    const there = (await new DiveStore().get(first))!;
    expect([there.review?.markdown, there.details.site]).toEqual(["new", "Koparki"]);
    phone.take(await pcExport());
    expect((await phone.dives.get(first))!.review?.markdown).toBe("new");
  });

  it("lets the later of two debriefs count, and keeps the other as an earlier version", async () => {
    await phone.dives.saveReview(first, "phone");
    await tick();
    await new DiveStore().saveReview(first, "PC");
    await pcTakes(await phone.pack());
    expect((await new DiveStore().get(first))!.review?.markdown).toBe("PC");
    await phone.dives.saveReview(first, "phone again");
    await pcTakes(await phone.pack());
    expect((await new DiveStore().get(first))!.review?.markdown).toBe("phone again");
    expect((await new DiveStore().versions(first)).map((v) => v.review?.markdown)).toContain("PC");
  });

  it("leaves the debrief alone when an older phone app says nothing about it", async () => {
    await new DiveStore().saveReview(first, "PC");
    phone.take(await pcExport());
    await phone.dives.updateDetails(first, { site: "Koparki" });
    const file = JSON.parse(await phone.pack()) as PhoneDives;
    for (const c of file.changes) if (c.kind === "dive") for (const doc of [c.base, c.mine]) delete doc?.review;
    await pcTakes(JSON.stringify(file));
    const there = (await new DiveStore().get(first))!;
    expect([there.review?.markdown, there.details.site]).toEqual(["PC", "Koparki"]);
    // And the next change from an updated app is merged onto that older copy.
    await new DiveStore().saveReview(first, "PC 2");
    await tick();
    await phone.dives.updateDetails(first, { buddy: "Ola" });
    await pcTakes(await phone.pack());
    expect((await new DiveStore().get(first))!.review?.markdown).toBe("PC 2");
  });

  it("undoes on the PC what was sent and then changed back", async () => {
    await phone.dives.updateDetails(first, { site: "Koparki" });
    await pcTakes(await phone.pack());
    await phone.dives.updateDetails(first, { site: null });
    expect(phone.state.changes).toHaveLength(1);
    await pcTakes(await phone.pack());
    expect((await new DiveStore().get(first))!.details.site).toBeUndefined();
    phone.take(await pcExport());
    expect(phone.state).toEqual(emptyState());
  });

  it("carries a dive logged by hand, its deletion and its return", async () => {
    const record = manualDive({ start: "2026-06-01T10:00", maxDepthM: 18, durationMin: 40 }, new Date().toISOString());
    await phone.dives.addManual(record);
    await pcTakes(await phone.pack());
    expect(await new DiveStore().get(record.id)).toBeDefined();
    await phone.dives.remove(record.id);
    await pcTakes(await phone.pack());
    expect(await new DiveStore().get(record.id)).toBeUndefined();
    await phone.dives.restore(record.id);
    await pcTakes(await phone.pack());
    expect(await new DiveStore().get(record.id)).toBeDefined();
    phone.take(await pcExport());
    expect(phone.state).toEqual(emptyState());
  });

  it("deletes on either side for good, into the bin", async () => {
    const [, second] = await new DiveStore().list();
    await phone.dives.remove(first);
    await phone.trips.delete("dahab");
    await phone.dives.updateDetails(second.id, { site: "Koparki" });
    await new DiveStore().remove(second.id);
    const lines = await pcTakes(await phone.pack());
    expect(lines[0].skipped).toHaveLength(1);
    expect(await new DiveStore().get(first)).toBeUndefined();
    expect(await new TripStore().get("dahab")).toBeUndefined();
    await new DiveStore().restore(first);
    phone.take(await pcExport());
    expect(await phone.dives.get(second.id)).toBeUndefined();
    expect(await phone.dives.get(first)).toBeDefined();
    expect(phone.state).toEqual(emptyState());
  });

  it("gives to-dos added on both sides their own numbers", async () => {
    await phone.trips.update("dahab", (p) => void addTodo(p, "From the phone", undefined, "2026-01-01T00:00:00.000Z"));
    await new TripStore().update("dahab", (p) => void addTodo(p, "From the PC", undefined, "2026-01-02T00:00:00.000Z"));
    await pcTakes(await phone.pack());
    const todos = (await new TripStore().get("dahab"))!.todos!;
    expect(todos.map((t) => t.text).sort()).toEqual(["Ask about nitrox", "From the PC", "From the phone"]);
    expect(new Set(todos.map((t) => t.id)).size).toBe(3);
  });
});

describe("files imported on the phone", () => {
  const AUTUMN = path.join(ROOT, "examples");
  const other = fs.readdirSync(AUTUMN).find((f) => f.endsWith(".uddf") && f !== "spring-2026.uddf")!;
  const bytes = new Uint8Array(fs.readFileSync(path.join(AUTUMN, other)));

  it("reach the PC with what was filled in, and don't return once deleted there", async () => {
    const { file, records } = phoneFile(other, bytes, await tick());
    phone.open(phone.pc, { ...phone.state, files: [file] });
    await phone.dives.updateDetails(records[0].id, { site: "Koparki" });
    await pcTakes(await phone.pack());
    expect((await new DiveStore().get(records[0].id))!.details.site).toBe("Koparki");
    await new DiveStore().remove(records[0].id);
    phone.take(await pcExport());
    expect(phone.state).toEqual(emptyState());
    expect(await phone.dives.get(records[0].id)).toBeUndefined();
  });

  it("stay on the phone when the PC couldn't read one", async () => {
    const { file } = phoneFile(other, bytes, await tick());
    phone.open(phone.pc, { ...phone.state, files: [file] });
    const sent = JSON.parse(await phone.pack()) as PhoneDives;
    sent.files[0].data = btoa("broken");
    expect((await pcTakes(JSON.stringify(sent)))[0].error).toBeDefined();
    expect(await takenFromPhone(activeBackend())).toBeUndefined();
    phone.take(await pcExport());
    expect(phone.state.files).toHaveLength(1);
  });
});

describe("a phone that started without the PC", () => {
  it("joins the PC's log without taking anything away from it", async () => {
    // Another phone sent its gear before: what the PC took from that one says nothing about this one.
    await phone.kit.update({ items: [{ name: "Mask", kind: "other" }] });
    await pcTakes(await phone.pack());

    const alone = new Phone();
    alone.open(noExportYet(), emptyState());
    expect(alone.state).toEqual(emptyState());
    const dive = manualDive({ start: "2026-06-01T10:00", maxDepthM: 18, durationMin: 40 }, new Date().toISOString());
    await alone.dives.addManual(dive);
    await alone.kit.update({ items: [{ name: "Torch", kind: "light" }] });
    const trip = (await alone.trips.saveOwn({ name: "Hel", dives: [{ site: "Wreck" }] }))!;
    const names = async () => (await new KitStore().get()).items.map((i) => i.name).sort();

    const lines = await pcTakes(await alone.pack());
    expect(lines).toEqual([expect.objectContaining({ dives: 1, trips: 1, kit: true, skipped: [] })]);
    expect(await names()).toEqual(["Fins", "Mask", "Torch"]);
    expect(await new DiveStore().get(dive.id)).toBeDefined();
    expect(await new TripStore().get(trip.id)).toMatchObject({ own: true, name: "Hel" });

    // Changed and sent again before any file from the PC came: a removal of its own counts too.
    await alone.kit.update({ remove: { items: [(await alone.kit.get()).items[0].id] } });
    await alone.trips.saveOwn({ name: "Hel in May", dives: [] }, trip.id);
    await pcTakes(await alone.pack());
    expect(await names()).toEqual(["Fins", "Mask"]);
    expect((await new TripStore().get(trip.id))!.name).toBe("Hel in May");

    alone.take(await pcExport());
    expect(alone.state).toEqual(emptyState());
    expect((await alone.dives.list()).length).toBe((await new DiveStore().list()).length);
    expect((await alone.kit.get()).items).toHaveLength(2);
  });

  it("doesn't bring back a trip of its own deleted on the PC", async () => {
    const trip = (await phone.trips.saveOwn({ name: "Hel", dives: [] }))!;
    await pcTakes(await phone.pack());
    await new TripStore().delete(trip.id);
    await phone.trips.saveOwn({ name: "Hel 2", dives: [] }, trip.id);
    await pcTakes(await phone.pack());
    expect(await new TripStore().get(trip.id)).toBeUndefined();
  });
});

describe("what the phone keeps", () => {
  it("holds the bin and earlier versions apart from the changes", async () => {
    await phone.dives.updateDetails(first, { site: "Koparki" });
    await phone.dives.remove(first);
    const own = phone.log.own();
    expect(Object.keys(own).map((n) => n.split("/")[0]).sort()).toEqual(["bin", "history"]);
    const again = new PhoneLog(own, async () => {});
    const kept = readState(JSON.parse(JSON.stringify(phone.state)), []);
    again.open(baseOf(phone.pc, []), kept.changes, kept.sent);
    expect(await new DiveStore(again).get(first)).toBeUndefined();
    expect((await new DiveStore(again).restore(first)).id).toBe(first);
    expect(again.changes()).toEqual([expect.objectContaining({ mine: expect.objectContaining({ details: { site: "Koparki" } }) })]);
  });

  it("takes over the changes of the app before", () => {
    const changes = fromOldEdits(withDetailsChange(noEdits(), first, { site: "Koparki" }, "2026-01-01T00:00:00Z"), phone.pc, [], "2026-12-23T00:00:00Z");
    expect(changes).toEqual([expect.objectContaining({ kind: "dive", id: first, at: "2026-12-23T00:00:00Z", mine: expect.objectContaining({ details: { site: "Koparki" } }) })]);
  });

  it("skips what is broken or not the app's own", () => {
    expect(readState(null, [])).toEqual(emptyState());
    expect(readState({ sent: [{ at: "x", docs: {} }, { at: 1 }], changes: "no" }, []).sent).toHaveLength(1);
    const doc = { details: { photos: [{ url: "javascript:alert(1)" }] }, start: 5 };
    const read = readChanges([
      { kind: "dive", id: "../../x", at: "a", base: null, mine: null },
      { kind: "dive", id: "abcdef12", at: "a", base: null, mine: doc, record: { id: "abcdef12" } },
      { kind: "dive", id: "abcdef12", at: "a", base: null, mine: "no" },
      { kind: "trip", id: "t", at: "a", base: null, mine: { id: "other" } },
      { kind: "kit", id: "kit", at: "a", base: null, mine: null },
      { kind: "what", id: "x", at: "a" },
      null,
    ]);
    expect(read).toEqual([{ kind: "dive", id: "abcdef12", at: "a", base: null, mine: { details: {}, start: null } }]);
  });

  it("never leaves a gear set with gear the other side removed", () => {
    const kit = (items: string[], sets: object[]) => ({ format: "divedeck/kit", updatedAt: "", items: items.map((id) => ({ id, name: id, kind: "fins" })), sets }) as never;
    const change = {
      kind: "kit",
      id: "kit",
      at: "2",
      base: kit(["fins", "mask"], []),
      mine: kit(["fins", "mask"], [{ id: "s", name: "S", itemIds: ["fins", "mask"], forNewDives: true }]),
    } as Extract<PhoneChange, { kind: "kit" }>;
    const merged = mergeChange(change, kit(["fins"], [{ id: "p", name: "P", itemIds: [], forNewDives: true }]), "1")!;
    expect(merged.sets.find((s) => s.id === "s")!.itemIds).toEqual(["fins"]);
    expect(merged.sets.filter((s) => s.forNewDives)).toHaveLength(1);
  });

  it("doesn't bring back a trip deleted on the PC", () => {
    const plan = { id: "t", name: "T", dives: [] } as unknown as TripPlan;
    expect(mergeChange({ kind: "trip", id: "t", at: "2", base: plan, mine: { ...plan, name: "U" } }, undefined, "")).toBeNull();
  });
});
