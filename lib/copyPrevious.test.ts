import { describe, expect, it } from "vitest";
import { copyFrom, previousDive } from "./copyPrevious";
import type { DiveRecord } from "./record";

const before = previousDive({ details: { buddy: "Robin", gearSetId: "lake", ballastKg: 0, centre: "Base", notes: "mine", feltTemp: "cold" } } as DiveRecord, 4);

describe("copying from the dive before", () => {
  it("takes what stays the same, not how the dive went", () => {
    expect(before).toEqual({ seq: 4, details: { buddy: "Robin", gearSetId: "lake", ballastKg: 0, centre: "Base" } });
    expect(copyFrom(before, {}, ["lake"])).toEqual(before.details);
  });

  it("fills only the empty fields, and offers nothing when none is", () => {
    expect(copyFrom(before, { buddy: "Alex", centre: "Other" }, ["lake"])).toEqual({ gearSetId: "lake", ballastKg: 0 });
    expect(copyFrom(before, before.details, ["lake"])).toBeNull();
    expect(copyFrom(null, {}, [])).toBeNull();
  });

  it("leaves out the lead of another set, and a set that is gone", () => {
    expect(copyFrom(before, { gearSetId: "sea" }, ["lake", "sea"])).toEqual({ buddy: "Robin", centre: "Base" });
    expect(copyFrom(before, {}, ["sea"])).not.toHaveProperty("gearSetId");
  });
});
