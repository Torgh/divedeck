import { describe, expect, it } from "vitest";
import { certDepth, depthLimit, pastLimit, type Cert } from "./certs";
import { experience } from "./experience";
import { emptyKit, KitInputError, updateKit } from "./kit";
import { manualDive } from "./manualDive";

const AT = "2026-12-13T10:00:00.000Z";
const card = (c: Partial<Cert>): Cert => ({ id: "x", level: "ow", ...c });

describe("certifications", () => {
  it("allow the deepest of the cards' depths", () => {
    expect(certDepth(card({ level: "aow" }))).toBe(30);
    expect(certDepth(card({ level: "nitrox" }))).toBeNull();
    expect(certDepth(card({ level: "other", maxDepthM: 24 }))).toBe(24);
    expect(depthLimit([card({ level: "ow" }), card({ level: "aow", agency: "PADI" }), card({ level: "nitrox" })])).toMatchObject({ maxDepthM: 30, cert: { agency: "PADI" } });
    expect(depthLimit([card({ level: "rescue" })])).toBeNull();
  });

  it("warn past the limit, with half a metre of grace", () => {
    const certs = [card({ level: "aow" })];
    expect(pastLimit(39.2, certs)).toMatchObject({ maxDepthM: 30 });
    expect(pastLimit(30.4, certs)).toBeNull();
    expect(pastLimit(50, [])).toBeNull();
  });

  it("are kept in the kit, with ids, trimmed, and checked", () => {
    const kit = updateKit(emptyKit(), { certs: [{ level: "ow", agency: " PADI ", date: "2024-05-01", number: "" }, { level: "aow", agency: "PADI", maxDepthM: 30 }] }, AT);
    expect(kit.certs).toEqual([
      { id: "padi-ow", level: "ow", agency: "PADI", date: "2024-05-01" },
      { id: "padi-aow", level: "aow", agency: "PADI", maxDepthM: 30 },
    ]);
    // The list is replaced whole; a kept id stays.
    expect(updateKit(kit, { certs: [kit.certs![1]] }, AT).certs).toEqual([kit.certs![1]]);
    expect(updateKit(kit, { certs: [] }, AT).certs).toBeUndefined();
    expect(() => updateKit(kit, { certs: [{ level: "jedi" as never }] }, AT)).toThrow(KitInputError);
    expect(() => updateKit(kit, { certs: [{ level: "ow", date: "May 2024" }] }, AT)).toThrow(KitInputError);
  });
});

describe("experience", () => {
  it("counts the log and the dives before it", () => {
    const dives = [
      manualDive({ start: "2026-07-02T10:30", maxDepthM: 18, durationMin: 45 }, AT, "a".repeat(24)),
      manualDive({ start: "2026-08-02T10:30", maxDepthM: 30, durationMin: 75 }, AT, "b".repeat(24)),
    ];
    expect(experience(dives, 40)).toEqual({ logged: 2, before: 40, total: 42, hours: 2, deepestM: 30, firstDate: "2026-07-02T10:30:00", lastDate: "2026-08-02T10:30:00" });
    expect(experience([])).toMatchObject({ total: 0, deepestM: null, firstDate: null });
  });
});
