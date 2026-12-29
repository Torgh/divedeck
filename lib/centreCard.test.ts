import { describe, expect, it } from "vitest";
import { centreCard } from "./centreCard";
import { emptyKit, type Kit, updateKit } from "./kit";

const kit: Kit = {
  ...emptyKit(),
  diver: { massKg: 74, heightCm: 174, shoeSize: "43" },
  items: [
    { id: "suit", name: "Revel 3/2", kind: "suit", size: "M" },
    { id: "boots", name: "Boots", kind: "boots", size: "42" },
    { id: "wing", name: "Wing", kind: "bcd" },
    { id: "reg", name: "Rented regulator", kind: "regulator", rented: true },
    { id: "cam", name: "Camera", kind: "camera" },
  ],
  sets: [{ id: "warm", name: "Warm", itemIds: ["suit", "wing", "reg", "cam", "gone"], ballastKg: 4 }],
  sites: [],
};

describe("the card for the dive centre", () => {
  it("lists sizes, typed in before the gear's own, lead, what is brought and what is needed", () => {
    expect(centreCard(kit, kit.sets[0])).toEqual({
      sizes: { suitSize: "M", shoeSize: "43" },
      massKg: 74,
      heightCm: 174,
      lead: { kg: 4, set: "Warm" },
      own: ["Revel 3/2", "Wing", "Camera"],
      rent: ["regulator", "fins", "computer", "tank"],
    });
  });

  it("doesn't guess what to rent without a gear set", () => {
    expect(centreCard({ ...kit, sets: [] }, undefined)).toMatchObject({ own: [], rent: [], lead: null, sizes: { suitSize: "M" } });
  });

  it("keeps the sizes in the kit, and removes an emptied one", () => {
    const next = updateKit(emptyKit(), { diver: { finSize: " 42-43 " } }, "T");
    expect(next.diver.finSize).toBe("42-43");
    expect(updateKit(next, { diver: { finSize: null } }, "T").diver).toEqual({});
  });
});
