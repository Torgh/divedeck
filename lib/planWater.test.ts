import { describe, expect, it } from "vitest";
import { emptyKit, updateKit } from "./kit";
import { planWater } from "./planWater";

const kit = updateKit(emptyKit(), { sites: [{ name: "Zakrzówek", water: "fresh" }] }, "2026-12-25T10:00:00.000Z");

describe("the water a plan's lead is for", () => {
  it("takes the site's, then the trip's, and never a lake set's for a dive on a trip", () => {
    const lake = { water: "fresh" as const };
    expect(planWater(kit, null, "zakrzówek", { water: "salt" })).toEqual({ water: "fresh", from: "site" });
    expect(planWater(kit, lake, "Marsa Shouna", { water: "brackish" })).toEqual({ water: "brackish", from: "trip" });
    expect(planWater(kit, lake, "Marsa Shouna", {})).toEqual({ water: "salt", from: "assumed" });
    expect(planWater(kit, lake, "Marsa Shouna", null)).toEqual({ water: "fresh", from: "set" });
    expect(planWater(kit, null, "", null)).toEqual({ water: "salt", from: "assumed" });
  });
});
