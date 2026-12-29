import { describe, expect, it } from "vitest";
import { diveIdsOf, fileForTripDeck, tripDeckPlan } from "./tripDeckFile";
import type { TripView } from "./tripViews";

describe("the two phone apps", () => {
  it("knows a plan from TripDeck among other files, and turns down a newer one", () => {
    expect(tripDeckPlan({ format: "tripdeck/dive-plan", version: 1, id: "t", plan: { name: "Malta" } })).toEqual({ id: "t", plan: { name: "Malta" } });
    expect(tripDeckPlan({ format: "divedeck/export" })).toBeNull();
    expect(tripDeckPlan(null)).toBeNull();
    expect(() => tripDeckPlan({ format: "tripdeck/dive-plan", version: 2, id: "t" })).toThrow("newer");
  });

  it("sends the trip back with every dive on it once", () => {
    const trip = { id: "t", name: "Malta / Gozo", dives: [{ logged: [{ id: "a" }], loggedThatDay: [{ id: "b" }] }, { logged: [], loggedThatDay: [{ id: "b" }] }] } as unknown as TripView;
    expect(diveIdsOf(trip)).toEqual(["a", "b"]);
    const file = fileForTripDeck(trip, { a: [[0, 0]] });
    expect(file.name).toBe("Malta Gozo.divedeck-trip.json");
    expect(JSON.parse(file.text)).toMatchObject({ format: "divedeck/trip", version: 1, id: "t", profiles: { a: [[0, 0]] } });
  });
});
