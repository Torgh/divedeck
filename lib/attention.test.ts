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
});
