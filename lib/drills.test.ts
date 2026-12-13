import { describe, expect, it } from "vitest";
import { overview } from "./coach";
import { drillStates, drillsToPractise } from "./drills";
import { manualDive } from "./manualDive";
import type { Drill } from "./drills";

const AT = "2026-12-13T10:00:00.000Z";
let n = 0;
const dive = (start: string, drills?: Drill[]) => {
  const r = manualDive({ start, maxDepthM: 12, durationMin: 40 }, AT, String(++n).padStart(24, "0"));
  if (drills) r.details.drills = drills;
  return r;
};

describe("skill drills", () => {
  const log = [dive("2026-01-10T10:00", ["smb", "maskClear"]), dive("2026-10-01T10:00", ["smb"]), dive("2026-11-01T10:00")];

  it("knows when each was last practised, the due ones first", () => {
    const states = drillStates(log, "2026-12-13");
    expect(states[0]).toMatchObject({ drill: "maskClear", times: 1, due: true, last: { seq: 1, date: "2026-01-10" } });
    expect(states.find((s) => s.drill === "smb")).toMatchObject({ times: 2, due: false, last: { seq: 2 } });
    expect(states.at(-1)?.drill).toBe("smb");
    expect(states.filter((s) => !s.last)).toHaveLength(5);
  });

  it("suggests the due ones only once the diver ticks drills", () => {
    expect(drillsToPractise(log, "2026-12-13")).toEqual(["maskClear", "hover", "regRecovery"]);
    expect(drillsToPractise([dive("2026-11-01T10:00")], "2026-12-13")).toEqual([]);
    expect(overview(log, "/data", [], [], ["maskClear"])).toContain("Skills not practised for half a year (suggest them for the next dive): maskClear.");
  });
});
