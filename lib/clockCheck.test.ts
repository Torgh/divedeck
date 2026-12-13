import { describe, expect, it } from "vitest";
import { readShift } from "../components/ClockCheck";
import { applyClockShift, clockFindings, formatShift, MAX_SHIFT_MIN, shiftStart } from "./clockCheck";
import { overview } from "./coach";
import { manualDive } from "./manualDive";

const AT = "2026-12-13T10:00:00.000Z";
let n = 0;
const dive = (start: string, minutes = 50) => manualDive({ start, maxDepthM: 18, durationMin: minutes }, AT, String(++n).padStart(24, "0"));

describe("dive computer clock", () => {
  it("finds dives in the future, before 2000 and starting during another", () => {
    const log = [dive("2000-01-01T00:05"), dive("2026-12-01T10:00"), dive("2026-12-01T10:30"), dive("2026-12-01T12:00"), dive("2026-12-14T09:00")];
    expect(clockFindings(log, "2026-12-13T20:00").map((f) => [f.seq, f.issue, f.during])).toEqual([
      [1, "reset", undefined],
      [3, "overlap", 2],
      [5, "future", undefined],
    ]);
    // Up to an hour ahead is a clock a little fast, not a wrong date.
    expect(clockFindings([dive("2026-12-13T20:45")], "2026-12-13T20:00")).toEqual([]);
  });

  it("moves a start and remembers the shift, adding up and undoable", () => {
    expect(shiftStart("2026-12-01T10:00", -90)).toBe("2026-12-01T08:30");
    expect(shiftStart("2026-12-31T23:30:15", 60)).toBe("2027-01-01T00:30:15");
    const r = dive("2026-12-01T10:00");
    applyClockShift(r, -60);
    applyClockShift(r, -30);
    expect([r.dive.start, r.details.clockShiftMin]).toEqual(["2026-12-01T08:30:00", -90]);
    applyClockShift(r, 90);
    expect([r.dive.start, r.details.clockShiftMin]).toEqual(["2026-12-01T10:00:00", undefined]);
    expect(() => applyClockShift(r, 0)).toThrow(RangeError);
    expect(() => applyClockShift(r, MAX_SHIFT_MIN + 1)).toThrow(RangeError);
    expect(() => applyClockShift({ ...r, dive: { ...r.dive, start: null } }, 60)).toThrow(RangeError);
    expect([formatShift(-90), formatShift(45)]).toEqual(["-1:30", "+0:45"]);
  });

  it("reads the hours typed in", () => {
    expect(["-1", "-1:30", "2", "1,5", "+0:45", "", "x", "0"].map(readShift)).toEqual([-60, -90, 120, 90, 45, null, null, null]);
  });

  it("lists them for the companion", () => {
    const log = [dive("2026-12-01T10:00"), dive("2026-12-01T10:30")];
    expect(overview(log, "/data", [], clockFindings(log, "2026-12-13T20:00"))).toContain("- Dive #2 at 2026-12-01T10:30:00: starts during dive #1.");
  });
});
