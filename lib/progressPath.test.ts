import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { fingerprint } from "./dive";
import { manualDive } from "./manualDive";
import { daysSince, goalChecks, nextCourses } from "./progressPath";
import { type DiveRecord, newRecord } from "./record";
import { parseUddf } from "./uddf";

const AT = "2026-12-13T10:00:00.000Z";
const deep = (n: number, depth = 25) => Array.from({ length: n }, (_, i) => manualDive({ start: `2026-01-${String((i % 28) + 1).padStart(2, "0")}T10:00`, maxDepthM: depth, durationMin: 40 }, AT, String(i).padStart(24, "0")));
const card = (level: never) => ({ id: level, level });

describe("the next courses", () => {
  it("are the ones not held whose card is held or one card away, the ready ones first", () => {
    const courses = nextCourses([card("aow" as never)], deep(5));
    expect(courses.map((c) => c.id)).toEqual(["nitrox", "deep", "rescue", "advancedNitrox", "divemaster"]);
    expect(courses.find((c) => c.id === "deep")).toMatchObject({ hasCard: true, ready: true });
    expect(courses.find((c) => c.id === "divemaster")).toMatchObject({ hasCard: false, dives: { need: 40, have: 5 }, ready: false });
    // The dives before DiveDeck count; deep dives come from the log.
    expect(nextCourses([card("rescue" as never)], deep(5), 40).find((c) => c.id === "divemaster")).toMatchObject({ ready: true, dives: { have: 45 } });
    expect(nextCourses([card("advancedNitrox" as never)], deep(30, 20)).find((c) => c.id === "deco")).toMatchObject({ ready: true, deepDives: { need: 10, have: 30 } });
    expect(nextCourses([], deep(5))).toEqual([]);
  });

  it("counts days since the last dive", () => {
    expect(daysSince("2026-06-13T10:00:00", "2026-12-13")).toBe(183);
    expect(daysSince(null, "2026-12-13")).toBeNull();
  });
});

describe("goals from the debriefs", () => {
  const spring = parseUddf(fs.readFileSync("examples/spring-2026.uddf")).map((d) => newRecord(fingerprint(d), d, "s.uddf", "x", AT));

  it("are checked on the dives after the last one that missed them", () => {
    // Every spring dive came up the last 3 m faster than 6 m/min: the last one sets the goal.
    const goals = goalChecks(spring);
    expect(goals.find((g) => g.id === "finalAscent")).toEqual({ id: "finalAscent", setOn: 5, keptOn: [] });
  });

  it("drop out once kept three times, and skip dives left out or logged by hand", () => {
    const calm = parseUddf(fs.readFileSync("fixtures/uddf/shearwater-style.uddf")).map((d) => newRecord(fingerprint(d), d, "c.uddf", "y", AT))[0];
    const copies = (n: number): DiveRecord[] =>
      Array.from({ length: n }, (_, i) => {
        const r = structuredClone(calm);
        r.id = `calm${i}`;
        r.dive.start = `2026-10-0${i + 1}T10:00:00`;
        return r;
      });
    const left = structuredClone(spring[0]);
    left.id = "left";
    left.dive.start = "2026-09-30T10:00:00";
    left.details.leaveOut = true;
    expect(goalChecks([...spring, ...copies(2)]).find((g) => g.id === "finalAscent")).toEqual({ id: "finalAscent", setOn: 5, keptOn: [6, 7] });
    expect(goalChecks([...spring, left, ...copies(3)]).find((g) => g.id === "finalAscent")).toBeUndefined();
    // Set more than 10 dives ago (the later ones logged by hand say nothing about it).
    const later = deep(11, 5).map((r) => ({ ...r, dive: { ...r.dive, start: r.dive.start!.replace("2026-01", "2026-11") } }));
    expect(goalChecks([...spring, ...later]).find((g) => g.id === "finalAscent")).toBeUndefined();
  });
});
