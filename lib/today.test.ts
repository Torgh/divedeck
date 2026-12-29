import { describe, expect, it } from "vitest";
import { diveGoal } from "./today";

const dive = (more: object) => ({ maxDepthM: 18, rmvLMin: 14, maxAscentRateMMin: 8, safetyStopS: 200, leftOut: false, ...more }) as never;

describe("the goal for today's dive", () => {
  it("is the habit being built, before what the latest dive needs", () => {
    expect(diveGoal({ goals: [{ id: "ascent" } as never], dives: [dive({})] })).toBe("goals.ascent");
    expect(diveGoal({ goals: [], dives: [dive({ safetyStopS: 20 }), dive({ leftOut: true })] })).toBe("few.focus.safetyStopS");
    expect(diveGoal({ goals: [], dives: [] })).toBeNull();
  });
});
