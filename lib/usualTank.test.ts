import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { fingerprint } from "./dive";
import { emptyKit, type Kit } from "./kit";
import { type DiveRecord, divesMissingData, newRecord } from "./record";
import { TRIP_FORMAT, type TripPlan } from "./trip";
import { tripView } from "./tripViews";
import { parseUddf } from "./uddf";
import { usualTank, withUsualTank } from "./usualTank";

const records: DiveRecord[] = parseUddf(fs.readFileSync(path.resolve(__dirname, "..", "examples", "spring-2026.uddf"))).map((d) => newRecord(fingerprint(d), d, "spring.uddf", "0", "2026-10-24T10:00:00.000Z"));
const kit: Kit = {
  ...emptyKit(),
  items: [
    { id: "steel", name: "12 L steel", kind: "tank", volumeL: 12 },
    { id: "alu", name: "11 L", kind: "tank", volumeL: 11 },
  ],
  sets: [
    { id: "lake", name: "Lake", itemIds: ["steel"] },
    { id: "sea", name: "Sea", itemIds: ["alu"], forNewDives: true },
  ],
};
const last = (details: DiveRecord["details"]) => records.map((r, i) => (i === records.length - 1 ? { ...r, details } : r));

describe("the tank to plan with", () => {
  it("is the last dive's set's, else that of the set for new dives", () => {
    expect(usualTank(last({ gearSetId: "lake" }), kit)).toEqual({ setId: "lake", tankL: 12, startBar: 200 });
    expect(usualTank(records, kit)).toMatchObject({ setId: "sea", tankL: 11 });
    expect(usualTank(last({ gearSetId: "gone" }), kit)).toMatchObject({ setId: "sea" });
  });

  it("is the latest logged one without a set, and unknown without either", () => {
    expect(usualTank(last({ tankVolumeL: 15 }), emptyKit())).toEqual({ setId: null, tankL: 15, startBar: 200 });
    expect(usualTank([], emptyKit())).toEqual({ setId: null, tankL: null, startBar: 200 });
  });

  it("is the trip's set's when one was chosen for it", () => {
    const other = kit.sets.find((s) => s.id !== usualTank(records, kit).setId)!;
    expect(usualTank(records, kit, other.id).setId).toBe(other.id);
    expect(usualTank(records, kit, "gone")).toEqual(usualTank(records, kit));
  });

  it("gives way to the one the plan names", () => {
    expect(withUsualTank({ tankL: 18 }, records, kit)).toEqual({ tankL: 18, startBar: 200 });
  });

  it("is the one a trip's cards are planned with, whatever was logged", () => {
    const trip: TripPlan = { format: TRIP_FORMAT, version: 1, id: "t", name: "T", createdAt: "", updatedAt: "", summary: null, dives: [{ itemId: "c", title: "Reef", maxDepthM: 18, prep: null, loggedDiveIds: [] }] };
    const { gasPlan } = tripView([trip], last({ gearSetId: "lake", tankVolumeL: 15 }), "t", new Date("2026-10-25T12:00:00Z"), "en", kit)!.dives[0].facts;
    expect(gasPlan).toMatchObject({ tankL: 12, startBar: 200 });
  });
});

it("doesn't count a dive without a debrief as missing something", () => {
  expect(divesMissingData([{ kind: "review", dives: ["a", "b"] }, { kind: "gas", dives: ["b"] }, { kind: "site", dives: ["b", "c"] }])).toBe(2);
});
