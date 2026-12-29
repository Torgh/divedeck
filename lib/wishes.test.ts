import { describe, expect, it } from "vitest";
import { emptyKit, KitInputError, updateKit } from "./kit";
import { manualDive } from "./manualDive";
import { wishesForTrip, wishViews } from "./wishes";

const AT = "2026-12-29T10:00:00.000Z";
const log = [18, 22].map((maxDepthM, i) => manualDive({ start: `2026-06-0${i + 1}T09:00`, maxDepthM, durationMin: 40, site: i ? "Koparki" : "Zakrzówek" }, AT, String(i).padStart(24, "0")));
const kit = updateKit(
  emptyKit(),
  {
    diver: { divesBefore: 10 },
    certs: [{ level: "aow" }],
    wishes: [
      { name: "Blue Hole", maxDepthM: 30, minDives: 12, level: "ow" },
      { name: "Zenobia", maxDepthM: 42, minDives: 50, level: "deep" },
      { name: "koparki", maxDepthM: 20 },
      { name: "Somewhere" },
    ],
  },
  AT,
);

describe("the wish list", () => {
  it("says what is within reach, what is missing, and what has been dived", () => {
    const [blueHole, zenobia, koparki, somewhere] = wishViews(kit, log);
    // A higher card covers a lower one.
    expect(blueHole).toMatchObject({ id: "blue-hole", missing: [], dived: null, unknown: false });
    expect(zenobia.missing).toEqual([
      { kind: "level", level: "deep" },
      { kind: "depth", limitM: 30 },
      { kind: "dives", have: 12, need: 50 },
      { kind: "experience", deepestM: 22 },
    ]);
    expect(koparki.dived).toMatchObject({ seq: 2 });
    expect(somewhere.unknown).toBe(true);
  });

  it("goes to one trip at a time, with a card id that stays", () => {
    const sent = updateKit(kit, { wishes: kit.wishes!.map((w) => (w.id === "blue-hole" ? { ...w, tripId: "t1" } : w)) }, AT);
    expect(wishesForTrip(sent, "t1")).toEqual([expect.objectContaining({ cardId: "wish-blue-hole", name: "Blue Hole", maxDepthM: 30 })]);
    expect(wishesForTrip(sent, "t2")).toEqual([]);
  });

  it("refuses a wish without a name, and drops an empty list", () => {
    expect(() => updateKit(kit, { wishes: [{ name: " " }] }, AT)).toThrow(KitInputError);
    expect(updateKit(kit, { wishes: [] }, AT).wishes).toBeUndefined();
  });
});
