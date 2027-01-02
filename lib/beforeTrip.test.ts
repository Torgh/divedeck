import { describe, expect, it } from "vitest";
import { bagItems, documentStatus, missingDocuments, packingList, suitAdvice, tripSet, tripWater, typicalMinC } from "./beforeTrip";
import { emptyKit, type Kit, KitInputError, updateKit } from "./kit";
import { manualDive } from "./manualDive";
import type { DiveRecord } from "./record";
import { mergeTripPlan, TRIP_FORMAT, type TripDive, type TripFlight, type TripPlan } from "./trip";

const AT = "2026-12-13T10:00:00.000Z";
const trip = (dives: Partial<TripDive>[]): TripPlan => ({ format: TRIP_FORMAT, version: 1, id: "t", name: "Egypt", createdAt: AT, updatedAt: AT, summary: null, dives: dives.map((d, i) => ({ itemId: `c${i}`, title: "Dive", prep: null, ...d })) }) as TripPlan;
const kit = updateKit(
  emptyKit(),
  {
    items: [
      { name: "Wetsuit 5", kind: "suit", suitType: "wetsuit", thicknessMm: 5 },
      { name: "Drysuit", kind: "suit", suitType: "drysuit" },
      { name: "Fins", kind: "fins" },
      { name: "Light", kind: "light" },
    ],
    sets: [{ name: "Warm", items: ["Wetsuit 5", "Fins"], forNewDives: true }, { name: "Cold", items: ["Drysuit", "Fins", "Light"] }],
    documents: [
      { kind: "medical", name: " Dr Nowak ", expires: "2027-01-10" },
      { kind: "insurance", name: "DAN Europe", number: "123", expires: "2027-06-01" },
    ],
  },
  AT,
);
const dive = (min: number, felt: "cold" | "ok" | "warm", set: string, n: number): DiveRecord => {
  const r = manualDive({ start: `2026-0${n}-01T10:00`, maxDepthM: 18, durationMin: 40, minTempC: min }, AT, String(n).padStart(24, "0"));
  r.details = { ...r.details, gearSetId: set, feltTemp: felt };
  return r;
};

describe("before a trip", () => {
  it("checks the documents against the trip's last day", () => {
    expect(kit.documents?.[0]).toMatchObject({ id: "medical-dr-nowak", name: "Dr Nowak" });
    const status = documentStatus(kit.documents!, "2027-01-20", "2026-12-13").map((d) => d.status);
    expect(status).toEqual(["expiresDuringTrip", "ok"]);
    expect(documentStatus([{ id: "a", kind: "medical", expires: "2026-12-01" }, { id: "b", kind: "other" }, { id: "c", kind: "other", expires: "2026-12-20" }], null, "2026-12-13").map((d) => d.status)).toEqual(["expired", "noDate", "expiresSoon"]);
    expect(missingDocuments([], trip([{ gas: "EAN32" }]))).toEqual(["insurance", "nitroxCard"]);
    expect(missingDocuments(kit.documents!, trip([{ gas: "air" }]))).toEqual([]);
    expect(() => updateKit(kit, { documents: [{ kind: "passport" as never }] }, AT)).toThrow(KitInputError);
    expect(() => updateKit(kit, { documents: [{ kind: "medical", expires: "soon" }] }, AT)).toThrow(KitInputError);
    expect(updateKit(kit, { documents: [] }, AT).documents).toBeUndefined();
  });

  it("matches the suits to the water from how they felt, else from their kind", () => {
    const records = [dive(24, "ok", "warm", 1), dive(21, "cold", "warm", 2), dive(8, "ok", "cold", 3)];
    const at = (c: number) => Object.fromEntries(suitAdvice(kit, records, c).map((s) => [s.item.name, s.verdict]));
    expect(at(26)).toEqual({ "Wetsuit 5": "fits", Drysuit: "warm" });
    expect(at(20)).toEqual({ "Wetsuit 5": "cold", Drysuit: "warm" });
    expect(at(12)).toEqual({ "Wetsuit 5": "cold", Drysuit: "fits" });
    expect(suitAdvice(kit, records, 26)[0]).toMatchObject({ fineDownToC: 24, coldAtC: 21 });
    // Never dived: the usual range for its kind.
    expect(Object.fromEntries(suitAdvice(kit, [], 20).map((s) => [s.item.name, s.verdict]))).toEqual({ "Wetsuit 5": "cold", Drysuit: "warm" });
    expect(Object.fromEntries(suitAdvice(kit, [], 23).map((s) => [s.item.name, s.verdict]))).toEqual({ "Wetsuit 5": "fits", Drysuit: "warm" });
    expect([typicalMinC({ thicknessMm: 7 }), typicalMinC({ thicknessMm: 3 }), typicalMinC({ thicknessMm: 1 }), typicalMinC({ suitType: "semidry" }), typicalMinC({})]).toEqual([18, 26, 28, 14, null]);
    expect(suitAdvice({ ...kit, items: [{ id: "s", name: "Old", kind: "suit" }] }, [], 20)[0].verdict).toBe("unknown");
  });

  it("packs the set for new dives and what the trip's cards ask for", () => {
    const list = packingList(kit, [], trip([{ title: "Night dive", gas: "EAN32" }]));
    expect(list.filter((l) => !l.isKey).map((l) => l.name)).toEqual(["Wetsuit 5", "Fins"]);
    expect(list.filter((l) => l.isKey).map((l) => l.name)).toEqual(["certCards", "logbook", "mask2", "smb", "torch", "nitroxCard", "insurance"]);
    // The set chosen for the trip comes before both.
    expect(packingList(kit, [], { ...trip([]), gearSetId: "cold" }).filter((l) => !l.isKey).map((l) => l.name)).toEqual(["Drysuit", "Fins", "Light"]);
    // No set for new dives: the one dived most; its own light means no extra torch.
    const noDefault = { ...kit, sets: kit.sets.map((s) => ({ ...s, forNewDives: undefined })) };
    const cold = packingList(noDefault, [dive(8, "ok", "cold", 3)], trip([{ title: "Night dive" }]));
    expect(cold.filter((l) => !l.isKey).map((l) => l.name)).toEqual(["Drysuit", "Fins", "Light"]);
    expect(cold.map((l) => l.name)).not.toContain("torch");
    expect(packingList(emptyKit(), [], trip([])).map((l) => l.name)).toEqual(["certCards", "logbook", "mask2", "insurance"]);
  });
});

describe("the bag", () => {
  const kit: Kit = {
    ...emptyKit(),
    items: [
      { id: "w", name: "Wing", kind: "bcd", weightKg: 4.2 },
      { id: "t", name: "Tank", kind: "tank", weightKg: 14 },
      { id: "r", name: "Regulator", kind: "regulator", rented: true },
      { id: "f", name: "Fins", kind: "fins" },
    ],
    sets: [{ id: "s", name: "Set", itemIds: ["w", "t", "r", "f"] }],
  };
  const trip = (flights: TripFlight[]) => ({ ...mergeTripPlan(undefined, { id: "t", name: "T", dives: [], flights }, "T1"), packed: ["set:Wing"] });

  it("holds the diver's own gear with its weight, and no tank on a plane", () => {
    expect(bagItems(kit, [], trip([{ date: "2027-01-01" }]))).toEqual([{ id: "w", name: "Wing", weightKg: 4.2, packed: true }, { id: "f", name: "Fins", packed: false }]);
    expect(bagItems(kit, [], trip([])).map((i) => i.id)).toEqual(["w", "t", "f"]);
  });
});

describe("the set for a trip", () => {
  const sets: Kit["sets"] = [
    { id: "lake", name: "Lake", itemIds: [], water: "fresh", forNewDives: true },
    { id: "sea", name: "Sea", itemIds: [], water: "salt" },
  ];
  const kit: Kit = { ...emptyKit(), sets, sites: [{ name: "Hańcza", water: "fresh" }] };
  const id = (plan: Partial<TripPlan>, k = kit) => tripSet(k, [], { ...trip([]), ...plan })?.id;

  it("is the one meant for its water, unless the diver chose another", () => {
    expect(id({ water: "salt" })).toBe("sea");
    expect(id({ water: "fresh" })).toBe("lake");
    expect(id({ water: "salt", gearSetId: "lake" })).toBe("lake");
    // Nobody said: salt, as the lead is worked out for.
    expect(id({})).toBe("sea");
    expect(id(trip([{ title: "Wall", site: "Hańcza" }]))).toBe("lake");
    expect(tripWater(kit, trip([{ title: "Wall", site: "Hańcza" }]))).toBe("fresh");
    expect(tripWater(kit, trip([]))).toBeNull();
  });

  it("stays the usual one when none is meant for that water", () => {
    expect(id({ water: "brackish" })).toBe("lake");
    expect(id({ water: "salt" }, { ...kit, sets: [{ id: "any", name: "Any", itemIds: [], forNewDives: true }, sets[1]] })).toBe("any");
  });
});
