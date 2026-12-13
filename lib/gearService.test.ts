import { describe, expect, it } from "vitest";
import { packingList } from "./beforeTrip";
import { addMonths, serviceDue, serviceStatus } from "./gearService";
import { emptyKit, KitInputError, updateKit } from "./kit";
import { TRIP_FORMAT, type TripPlan } from "./trip";

const AT = "2026-12-13T10:00:00.000Z";

describe("gear service", () => {
  it("adds months, keeping to the month's last day", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-11-15", 12)).toBe("2027-11-15");
    expect(addMonths("2026-12-01", 1)).toBe("2027-01-01");
  });

  it("says what is due, by the trip's end or within 30 days", () => {
    const kit = updateKit(
      emptyKit(),
      {
        items: [
          { name: "Reg", kind: "regulator", lastService: "2025-11-01", serviceMonths: 12 },
          { name: "BCD", kind: "bcd", lastService: "2026-03-01", serviceMonths: 12 },
          { name: "Computer", kind: "computer", lastService: "2026-06-20", serviceMonths: 6 },
          { name: "Torch", kind: "light", lastService: "2026-12-01", serviceMonths: 12 },
          { name: "Rental reg", kind: "regulator", lastService: "2020-01-01", serviceMonths: 12, rented: true },
          { name: "Fins", kind: "fins" },
        ],
      },
      AT,
    );
    expect(serviceDue(kit.items[5])).toBeNull();
    expect(serviceStatus(kit, "2026-12-13", "2027-03-10").map((s) => [s.item.name, s.status])).toEqual([
      ["Reg", "overdue"],
      ["BCD", "dueBy"],
      ["Computer", "dueBy"],
      ["Torch", "ok"],
    ]);
    // No trip: only what is overdue or due within 30 days.
    expect(serviceStatus(kit, "2026-12-13").map((s) => s.status)).toEqual(["overdue", "ok", "soon", "ok"]);
    expect(() => updateKit(kit, { items: [{ id: kit.items[0].id, lastService: "last year" }] }, AT)).toThrow(KitInputError);
  });

  it("leaves rented gear off the packing list's own items, as something to rent there", () => {
    const kit = updateKit(emptyKit(), { items: [{ name: "Fins", kind: "fins" }, { name: "Tank", kind: "tank", rented: true }], sets: [{ name: "Holiday", items: ["Fins", "Tank"], forNewDives: true }] }, AT);
    const trip = { format: TRIP_FORMAT, version: 1, id: "t", name: "T", createdAt: AT, updatedAt: AT, summary: null, dives: [] } as unknown as TripPlan;
    expect(packingList(kit, [], trip).filter((l) => !l.isKey).map((l) => [l.name, l.reason])).toEqual([
      ["Fins", "set"],
      ["Tank", "rent"],
    ]);
  });
});
