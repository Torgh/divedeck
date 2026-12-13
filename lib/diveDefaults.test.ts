import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Dive } from "./dive";
import { newDiveDetails, siteSuggestions } from "./diveDefaults";
import { emptyKit, type Kit, updateKit } from "./kit";
import { manualDive } from "./manualDive";
import { TRIP_FORMAT, type TripDive, type TripPlan } from "./trip";
import { DiveStore } from "./server/diveStore";
import { KitStore } from "./server/kitStore";
import { importUpload } from "./server/phoneImport";
import { TripStore } from "./server/tripStore";
import { isolateEnv, restoreEnv } from "../test-env";

const AT = "2026-12-13T10:00:00.000Z";
const kit: Kit = updateKit(
  emptyKit(),
  {
    items: [
      { name: "Steel 12", kind: "tank", volumeL: 12 },
      { name: "Wetsuit", kind: "suit" },
    ],
    sets: [
      { name: "Warm water", items: ["Steel 12", "Wetsuit"], forNewDives: true },
      { name: "Cold", items: ["Wetsuit"] },
    ],
  },
  AT,
);
const card = (date: string, site: string, gas?: string): TripDive => ({ itemId: site, title: site, date, site, gas, prep: null }) as TripDive;
const trip = (dives: TripDive[]): TripPlan => ({ format: TRIP_FORMAT, version: 1, id: "t1", name: "Egypt", destination: "Hurghada", createdAt: AT, updatedAt: AT, summary: null, dives }) as TripPlan;
const dive = (over: Partial<Dive> = {}): Dive => ({ ...manualDive({ start: "2027-03-02T09:00", maxDepthM: 20, durationMin: 50 }, AT).dive, manual: undefined, ...over });

describe("what a new dive is given", () => {
  it("the set for new dives, with its tank's volume when the computer has none", () => {
    expect(newDiveDetails(dive(), kit, [])).toEqual({ gearSetId: "warm-water", tankVolumeL: 12 });
    const withTank = dive({ tanks: [{ id: "t", mixId: null, volumeL: 15, startBar: 200, endBar: 50 }] });
    expect(newDiveDetails(withTank, kit, [])).toEqual({ gearSetId: "warm-water" });
    expect(newDiveDetails(dive(), emptyKit(), [])).toEqual({});
  });

  it("only one set is for new dives", () => {
    const next = updateKit(kit, { sets: [{ name: "Cold", forNewDives: true }] }, AT);
    expect(next.sets.filter((s) => s.forNewDives).map((s) => s.name)).toEqual(["Cold"]);
    expect(newDiveDetails(dive(), next, [])).toEqual({ gearSetId: "cold" });
  });

  it("the site, place and gas of the trip card planned that day, when there is one site", () => {
    const plans = [trip([card("2027-03-02", "Abu Nuhas", "EAN32"), card("2027-03-03", "Thistlegorm")])];
    expect(newDiveDetails(dive(), emptyKit(), plans)).toEqual({ site: "Abu Nuhas", location: "Hurghada", gas: { o2: 0.32, he: 0 } });
    // Two sites that day: the diver says which.
    expect(newDiveDetails(dive(), emptyKit(), [trip([card("2027-03-02", "A"), card("2027-03-02", "B")])])).toEqual({});
    // The computer's site wins; no date, no card.
    expect(newDiveDetails(dive({ site: "Mine" }), emptyKit(), plans)).toEqual({});
    expect(newDiveDetails(dive({ start: null }), emptyKit(), plans)).toEqual({});
  });

  it("suggests the day's cards first, then the log's sites", () => {
    const logged = manualDive({ start: "2026-07-02T10:30", maxDepthM: 18, durationMin: 45, site: "Koparki" }, AT);
    const now = manualDive({ start: "2027-03-02T09:00", maxDepthM: 18, durationMin: 45 }, AT);
    const plans = [trip([card("2027-03-02", "Abu Nuhas"), card("2027-03-02", "koparki")])];
    expect(siteSuggestions(now, [logged, now], plans)).toEqual([
      { name: "Abu Nuhas", location: "Hurghada", trip: "Egypt" },
      { name: "koparki", location: "Hurghada", trip: "Egypt" },
    ]);
    expect(siteSuggestions(now, [logged, now], [])).toEqual([{ name: "Koparki", location: null }]);
  });
});

describe("importing with what new dives are given", () => {
  let home: string;
  const saved = { ...process.env };
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "adm-defaults-"));
    isolateEnv(home);
  });
  afterEach(() => {
    restoreEnv(saved);
    fs.rmSync(home, { recursive: true, force: true });
  });

  it("fills in the set and tank on an uploaded dive", async () => {
    const stores = { dives: new DiveStore(), trips: new TripStore(), kit: new KitStore() };
    await stores.kit.put(kit);
    const data = new Uint8Array(fs.readFileSync(path.resolve(__dirname, "..", "fixtures", "uddf", "shearwater-style.uddf")));
    await importUpload("sw.uddf", data, stores);
    const [r] = await stores.dives.list();
    expect(r.details).toMatchObject({ gearSetId: "warm-water" });
  });
});
