import { describe, expect, it } from "vitest";
import { attentionItems, isWarning } from "./attention";

describe("needs attention", () => {
  it("puts what is wrong or late first, then what is soon, then what is worth doing", () => {
    const items = attentionItems({
      clock: [{ id: "a", seq: 3, start: "2000-01-01T00:00", issue: "reset" }],
      reminders: [
        { kind: "service", id: "reg", name: "Reg", date: "2026-12-20", late: false },
        { kind: "document", id: "med", name: "", docKind: "medical", date: "2026-12-01", late: true },
      ],
      todoDives: 2,
      daysSinceLastDive: 200,
      refresherDays: 180,
      drills: ["smb"],
    });
    expect(items.map((i) => i.kind)).toEqual(["clock", "document", "service", "refresher", "todos", "drills"]);
    expect(items.map(isWarning)).toEqual([true, true, false, true, false, false]);
    expect(items[3]).toEqual({ kind: "refresher", months: 6 });
  });

  it("says nothing when all is well", () => {
    expect(attentionItems({ daysSinceLastDive: 20, refresherDays: 180, todoDives: 0 })).toEqual([]);
    expect(attentionItems({})).toEqual([]);
  });

  it("puts a safety problem on a recent dive first, linking to the latest one", () => {
    const d = (seq: number, worstSeverity: "critical" | "warning" | "good", maxDepthM = 20, leftOut = false) => ({ id: `d${seq}`, seq, leftOut, maxDepthM, worstSeverity });
    const items = attentionItems({ dives: [d(1, "critical", 2.4), d(2, "warning"), d(3, "critical"), d(4, "good")], todoDives: 1 });
    expect(items[0]).toEqual({ kind: "safety", seqs: [3], of: 3, id: "d3" });
    expect(isWarning(items[0])).toBe(true);
    // An older problem, a pool session or a dive left out of the stats don't raise it.
    expect(attentionItems({ dives: [d(1, "critical"), d(2, "good"), d(3, "good"), d(4, "good")] })).toEqual([]);
    expect(attentionItems({ dives: [d(1, "good"), d(2, "critical", 3), d(3, "critical", 20, true)] })).toEqual([]);
  });
});
