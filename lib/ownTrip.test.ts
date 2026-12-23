import { describe, expect, it } from "vitest";
import { saveOwnTrip } from "./ownTrip";
import { mergeTripPlan, setPacked } from "./trip";

const NOW = "2027-01-01T00:00:00.000Z";
const form = { name: " Dahab ", startDate: "2027-03-01", endDate: "2027-03-08", dives: [{ site: "Canyon", date: "2027-03-03", maxDepthM: 28 }, { site: "Blue Hole", date: "2027-03-02", gas: "EAN32" }] };

describe("a trip added here", () => {
  it("is saved as TripDeck's are, with ids of its own and the dives by date", () => {
    const plan = saveOwnTrip(undefined, form, NOW);
    expect(plan).toMatchObject({ own: true, name: "Dahab", dives: [{ site: "Blue Hole", title: "Blue Hole", prep: null }, { site: "Canyon", maxDepthM: 28 }] });
    expect(new Set([plan.id, ...plan.dives.map((d) => d.itemId)]).size).toBe(3);
  });

  it("keeps the preparation of a dive that stays, not of one now at another site", () => {
    const first = saveOwnTrip(undefined, form, NOW);
    const prepared = mergeTripPlan(first, { id: first.id, name: first.name, flights: [{ date: "2027-03-01", from: "WAW" }, { date: "2027-03-08", time: "10:00", from: "SSH" }], dives: first.dives.map(({ itemId, site, title, date }) => ({ itemId, site, title, date, lat: 28.5, prepMarkdown: "Ready", verdict: "ready" as const })) }, NOW);
    expect(prepared.own).toBe(true);
    const [hole, canyon] = prepared.dives;
    const edited = saveOwnTrip(prepared, { name: "Dahab", flight: { date: "2027-03-09" }, dives: [{ itemId: hole.itemId, site: "Blue Hole", maxDepthM: 20 }, { itemId: canyon.itemId, site: "Islands" }] }, NOW);
    expect(edited.dives.find((d) => d.itemId === hole.itemId)).toMatchObject({ prep: { markdown: "Ready" }, verdict: { status: "ready" }, maxDepthM: 20, lat: 28.5 });
    const moved = edited.dives.find((d) => d.itemId === canyon.itemId)!;
    expect(moved).toMatchObject({ title: "Islands", prep: null });
    expect(moved.verdict).toBeUndefined();
    expect(moved.lat).toBeUndefined();
    expect(edited.flights).toEqual([{ date: "2027-03-01", from: "WAW" }, { date: "2027-03-09", from: "SSH" }]);
  });

  it("refuses what makes no sense, and a trip that is TripDeck's", () => {
    expect(() => saveOwnTrip(undefined, { ...form, endDate: "2027-02-01" }, NOW)).toThrow("ends before");
    expect(() => saveOwnTrip(undefined, { ...form, dives: [{ site: " " }] }, NOW)).toThrow("needs a site");
    expect(() => saveOwnTrip(mergeTripPlan(undefined, { id: "x", name: "X", dives: [] }, NOW), form, NOW)).toThrow("TripDeck");
  });
});

it("keeps the emergency card and the packing ticks when the companion saves a trip again", () => {
  const saved = mergeTripPlan(undefined, { id: "x", name: "X", dives: [] }, NOW);
  setPacked(saved, "set:Fins", true);
  saved.emergency = { savedAt: NOW, source: "https://example.com", chamber: "Dahab" };
  expect(mergeTripPlan(saved, { id: "x", name: "X", dives: [] }, NOW)).toMatchObject({ packed: ["set:Fins"], emergency: { chamber: "Dahab" } });
});
