import { describe, expect, it } from "vitest";
import { fitZoom, project } from "../components/SiteMap";
import { emptyKit, KitInputError, updateKit } from "./kit";
import { manualDive } from "./manualDive";
import { applyDetailsPatch, cleanLife } from "./record";
import { lifeSeen, lifeSuggestions, siteCatalogue } from "./siteCatalogue";
import { TRIP_FORMAT, type TripPlan } from "./trip";

const AT = "2026-12-13T10:00:00.000Z";
const dive = (n: number, site: string, life: string[] = [], photos: { url: string; caption?: string }[] = []) => {
  const r = manualDive({ start: `2026-0${n}-01T10:00`, maxDepthM: 18, durationMin: 40, site }, AT, String(n).padStart(24, "0"));
  r.details = { ...r.details, marineLife: life, photos };
  return r;
};

describe("memories", () => {
  it("keeps the species tidy: trimmed, no repeats in any case, empty ones cleared", () => {
    expect(cleanLife([" Green  turtle ", "moray", "green turtle", ""])).toEqual(["Green turtle", "moray"]);
    expect(applyDetailsPatch({ marineLife: ["moray"] }, { marineLife: [" ", ""] })).toEqual({});
    expect(applyDetailsPatch({}, { marineLife: ["Moray", "moray"] })).toEqual({ marineLife: ["Moray"] });
  });

  it("gathers what was seen and the photos at each site, and where it is", () => {
    const records = [
      dive(1, "Blue Hole", ["Moray", "Turtle"], [{ url: "https://photos.example/a", caption: "Arch" }]),
      dive(2, "blue hole", ["moray"]),
      dive(3, "Canyon"),
      dive(4, "Lighthouse"),
    ];
    expect(lifeSeen(records)).toEqual([{ name: "Moray", dives: 2 }, { name: "Turtle", dives: 1 }]);
    const kit = updateKit(emptyKit(), { sitePositions: [{ name: "Blue Hole", lat: 28.572081, lng: 34.537123 }] }, AT);
    expect(kit.sitePositions).toEqual([{ name: "Blue Hole", lat: 28.57208, lng: 34.53712 }]);
    const trip = { format: TRIP_FORMAT, version: 1, id: "t", name: "T", createdAt: AT, updatedAt: AT, summary: null, dives: [{ itemId: "c", title: "Canyon", site: "Canyon", lat: 28.55, lng: 34.52, prep: null }], sites: [{ id: "x", name: "Nowhere" }] } as unknown as TripPlan;
    const sites = Object.fromEntries(siteCatalogue(records, kit, [trip]).map((s) => [s.spellings.find((n) => n !== n.toLowerCase()) ?? s.name, s]));
    expect(sites["Blue Hole"]).toMatchObject({ position: { lat: 28.57208, lng: 34.53712, from: "kit" }, life: [{ name: "Moray", dives: 2 }, { name: "Turtle", dives: 1 }], photos: [{ url: "https://photos.example/a", caption: "Arch", seq: 1 }] });
    expect(sites.Canyon.position).toEqual({ lat: 28.55, lng: 34.52, from: "trip" });
    expect(sites.Lighthouse.position).toBeNull();
    // Removing a position, and bad ones.
    expect(updateKit(kit, { sitePositions: [{ name: "blue hole", lat: null }] }, AT).sitePositions).toBeUndefined();
    expect(() => updateKit(kit, { sitePositions: [{ name: "X", lat: 95, lng: 0 }] }, AT)).toThrow(KitInputError);
    expect(() => updateKit(kit, { sitePositions: [{ name: "X", lat: 10 }] }, AT)).toThrow(KitInputError);
    expect(() => updateKit(kit, { sitePositions: [{ name: " ", lat: 10, lng: 10 }] }, AT)).toThrow(KitInputError);
    expect(updateKit(kit, { sitePositions: [{ name: "Blue hole", lat: 1, lng: 2 }] }, AT).sitePositions).toEqual([{ name: "Blue hole", lat: 1, lng: 2 }]);
  });

  it("zooms the map to fit the sites", () => {
    expect(project(0, 0, 0)).toEqual([128, 128]);
    const dahab = [{ lat: 28.572, lng: 34.537 }, { lat: 28.55, lng: 34.52 }];
    expect(fitZoom(dahab)).toBe(13);
    expect(fitZoom([...dahab, { lat: 54.4, lng: 18.6 }])).toBeLessThan(6);
    expect(fitZoom([{ lat: 80, lng: -170 }, { lat: -80, lng: 170 }])).toBe(2);
  });

  it("suggests species seen at the same site first, then the rest of the log", () => {
    const records = [dive(1, "Reef", ["Moray", "Lionfish"]), dive(2, "Wreck", ["Barracuda", "Barracuda", "Turtle"]), dive(3, "Wreck", ["Turtle"]), dive(4, "Reef", ["moray"])];
    expect(lifeSuggestions(records[3], records)).toEqual(["Lionfish", "Turtle", "Barracuda"]);
    expect(lifeSuggestions(dive(5, ""), records)).toEqual(["Moray", "Turtle", "Barracuda", "Lionfish"]);
  });
});
