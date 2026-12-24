import { describe, expect, it } from "vitest";
import { type PlannedDive, planSecondDive } from "./twoDives";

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
