import { describe, expect, it } from "vitest";
import { manualDive } from "./manualDive";
import { divedToday, type PlannedDive, planSecondDive } from "./twoDives";

const dive = (change: Partial<PlannedDive> = {}): PlannedDive => ({ depthM: 20, tankL: 12, startBar: 200, rmvLMin: 15, o2: 0.32, he: 0, minutes: 40, ...change });

describe("the second dive of the day", () => {
  it("has its own gas plan, and no problems when it is shallower after a good break", () => {
    const plan = planSecondDive(dive({ depthM: 25 }), 90, dive({ depthM: 15 }));
    expect(plan.problems).toEqual([]);
    expect(plan.gas.rockBottomBar).toBeGreaterThanOrEqual(50);
  });

  it("carries half of the oxygen clock over 90 minutes at the surface", () => {
    const first = dive({ depthM: 32, minutes: 60 }); // ppO2 about 1.35
    const none = planSecondDive(first, 0, dive({ depthM: 10, o2: 0.21 }));
    const half = planSecondDive(first, 90, dive({ depthM: 10, o2: 0.21 }));
    expect(none.cnsAtStart).toBe(none.cnsAfterFirst);
    expect(Math.abs(half.cnsAtStart - half.cnsAfterFirst / 2)).toBeLessThanOrEqual(1);
    expect(half.cnsAfterSecond).toBe(half.cnsAtStart); // ppO2 under 0.5 adds nothing
  });

  it("says when it is deeper, too soon, or longer than the gas lasts", () => {
    expect(planSecondDive(dive({ depthM: 15 }), 30, dive({ depthM: 25, minutes: 90 })).problems).toEqual(["gasTooShort", "deeper", "shortInterval"]);
  });

  it("warns, then stops, as the oxygen clock of both dives fills up", () => {
    const long = dive({ depthM: 33, minutes: 70, tankL: 24 });
    expect(planSecondDive(long, 90, dive({ depthM: 30, minutes: 60, tankL: 24 })).problems).toContain("cnsHigh");
    expect(planSecondDive(long, 0, long).problems).toContain("cnsUnsafe");
  });
});

describe("the dives already logged today", () => {
  const AT = "2027-03-02T20:00:00.000Z";
  let id = 0;
  const logged = (start: string, maxDepthM: number, durationMin: number, gas?: { o2: number; he: number }) => manualDive({ start, maxDepthM, durationMin, gas }, AT, String(++id).padStart(24, "0"));

  it("come before the next one: the last way out of the water, the deepest, how long ago", () => {
    const log = [logged("2027-03-01T09:00", 40, 30), logged("2027-03-02T09:00", 28, 40), logged("2027-03-02T11:30", 15, 50)];
    expect(divedToday(log, "2027-03-02T14:00")).toMatchObject({ seq: 3, start: "2027-03-02T11:30", end: "2027-03-02T12:20", count: 2, depthM: 28, sinceMin: 100 });
  });

  it("are none on a new day, or when the clock says they are still to come", () => {
    const log = [logged("2027-03-01T09:00", 40, 30), logged("2027-03-02T15:00", 20, 40)];
    expect(divedToday(log, "2027-03-02T08:00")).toBeNull();
    expect(divedToday([], "2027-03-02T08:00")).toBeNull();
  });

  it("carry their oxygen clock on, less what the breaks took off", () => {
    const one = divedToday([logged("2027-03-02T09:00", 32, 60, { o2: 0.32, he: 0 })], "2027-03-02T10:00")!;
    const two = divedToday([logged("2027-03-02T09:00", 32, 60, { o2: 0.32, he: 0 }), logged("2027-03-02T11:30", 32, 60, { o2: 0.32, he: 0 })], "2027-03-02T12:30")!;
    expect(one.cnsPercent).toBeGreaterThan(20);
    expect(two.cnsPercent).toBeCloseTo(one.cnsPercent * 1.5, 1); // 90 minutes in between
    const next = planSecondDive(one, 90, dive({ depthM: 10, o2: 0.21 }));
    expect(next.cnsAtStart).toBe(Math.round(one.cnsPercent / 2));
    expect(planSecondDive(one, 90, dive({ depthM: 40 })).problems).toContain("deeper");
  });
});
