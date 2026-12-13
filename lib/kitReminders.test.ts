import { describe, expect, it } from "vitest";
import { overview } from "./coach";
import { emptyKit, updateKit } from "./kit";
import { kitReminders, reminderLines } from "./kitReminders";
import { manualDive } from "./manualDive";

const AT = "2026-12-13T10:00:00.000Z";

describe("gear and document reminders", () => {
  const kit = updateKit(
    emptyKit(),
    {
      items: [
        { name: "Reg", kind: "regulator", lastService: "2025-11-01", serviceMonths: 12 },
        { name: "BCD", kind: "bcd", lastService: "2026-01-01", serviceMonths: 12 },
        { name: "Computer", kind: "computer", lastService: "2026-06-20", serviceMonths: 6 },
      ],
      documents: [
        { kind: "medical", expires: "2026-12-01" },
        { kind: "insurance", name: "DAN", expires: "2027-01-05" },
        { kind: "nitroxCard" },
      ],
    },
    AT,
  );

  it("lists what is overdue or due within 30 days, the most urgent first", () => {
    const r = kitReminders(kit, "2026-12-13");
    expect(r.map((x) => [x.name || x.docKind, x.date, x.late])).toEqual([
      ["Reg", "2026-11-01", true],
      ["medical", "2026-12-01", true],
      ["Computer", "2026-12-20", false],
      ["BCD", "2027-01-01", false],
      ["DAN", "2027-01-05", false],
    ]);
    expect(reminderLines(r)).toEqual([
      "- Reg: service overdue since 2026-11-01.",
      "- medical (document): expired on 2026-12-01.",
      "- Computer: service due 2026-12-20.",
      "- BCD: service due 2027-01-01.",
      "- DAN (document): runs out on 2027-01-05.",
    ]);
    expect(kitReminders(emptyKit(), "2026-12-13")).toEqual([]);
  });

  it("puts them in the companion's overview", () => {
    const dive = manualDive({ start: "2026-12-01T10:00", maxDepthM: 12, durationMin: 40 }, AT, "1".padStart(24, "0"));
    const text = overview([dive], "/data", kitReminders(kit, "2026-12-13"));
    expect(text).toContain("Gear and documents (overdue or due within 30 days; mention them):\n- Reg: service overdue since 2026-11-01.");
    expect(overview([dive], "/data")).not.toContain("Gear and documents");
  });
});
