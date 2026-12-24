import { describe, expect, it } from "vitest";
import { median, planGas, rmvFromLog } from "./gasPlan";

describe("planGas", () => {
  it("works out the rock bottom two divers need from depth", () => {
    // 2 × 30 L/min: 1 min at 34 m, 3.2 min up to 5 m, 3 min at 5 m, then up: about 1150 L, 77 bar in 15 L.
    const p = planGas({ depthM: 34, tankL: 15, startBar: 200, rmvLMin: 25 });
    expect(p.sharedRmvLMin).toBe(60);
    expect(p.rockBottomExactBar).toBeGreaterThan(70);
    expect(p.rockBottomExactBar).toBeLessThan(80);
    expect(p.rockBottomBar).toBe(80);
    expect(p.usableBar).toBe(120);
    expect(p.thirdsTurnBar).toBe(160);
    expect(p.problems).toEqual(["narcosis"]);
  });

  it("uses the diver's RMV when it is above the stressed figure, and never goes under 50 bar", () => {
    expect(planGas({ depthM: 34, tankL: 15, startBar: 200, rmvLMin: 40 }).sharedRmvLMin).toBe(80);
    expect(planGas({ depthM: 6, tankL: 15, startBar: 200, rmvLMin: 15 }).rockBottomBar).toBe(50);
  });

  it("says how long the gas lasts at depth", () => {
    const p = planGas({ depthM: 20, tankL: 12, startBar: 200, rmvLMin: 20 });
    // 20 L/min × 2.97 ≈ 59 L/min at 20 m
    expect(p.atDepthLMin).toBeCloseTo(59.5, 0);
    expect(p.minutesAtDepth).toBe(Math.floor((p.usableBar * 12) / p.atDepthLMin));
  });

  it("flags a gas too rich for the depth and a tank too small", () => {
    const rich = planGas({ depthM: 40, tankL: 12, startBar: 200, rmvLMin: 20, o2: 0.32 });
    expect(rich.mod14M).toBeCloseTo(33.6, 0);
    expect(rich.problems).toContain("ppo2Unsafe");
    const small = planGas({ depthM: 40, tankL: 7, startBar: 150, rmvLMin: 20 });
    expect(small.notEnoughGas).toBe(true);
    expect(small.problems).toContain("notEnoughGas");
    expect(small.minutesAtDepth).toBe(0);
  });

  it("says when keeping the rock bottom leaves no time at depth", () => {
    // 200 bar covers the rock bottom of 190, but the turn would be at the start pressure.
    const p = planGas({ depthM: 60, tankL: 12, startBar: 200, rmvLMin: 19.3 });
    expect(p).toMatchObject({ notEnoughGas: false, thirdsTurnBar: 200, minutesAtDepth: 0 });
    expect(p.problems).toEqual(["ppo2High", "noBottomTime", "narcosis"]);
    expect(planGas({ depthM: 40, tankL: 12, startBar: 200, rmvLMin: 19.3 }).problems).toEqual(["narcosis"]);
  });

  it("counts helium out of the narcotic depth", () => {
    expect(planGas({ depthM: 50, tankL: 24, startBar: 200, rmvLMin: 20, o2: 0.18, he: 0.45 }).endM).toBeLessThan(30);
  });
});

describe("median", () => {
  it("takes the middle value", () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
});

describe("rmvFromLog", () => {
  const dive = (rmvLMin: number | null, maxDepthM = 20, leftOut = false, bottomRmvLMin: number | null = null) => ({ leftOut, maxDepthM, rmvLMin, bottomRmvLMin });

  it("leaves out a pool or shallow session and the dives left out of the stats", () => {
    // A pool session at 2.4 m breathes little; counting it made the plan too hopeful.
    const log = [dive(21.4, 2.4), dive(27.4, 39.2, false, 34.9), dive(32.1, 34.5, false, 39.6), dive(23.9, 19.4, false, 24.4), dive(10, 18, true)];
    expect(rmvFromLog(log)).toEqual({ rmv: 27.4, bottom: 34.9, dives: 3 });
  });

  it("takes the latest dives only, and nothing without any", () => {
    const many = Array.from({ length: 14 }, (_, i) => dive(i < 4 ? 100 : 20));
    expect(rmvFromLog(many)).toMatchObject({ rmv: 20, dives: 10 });
    expect(rmvFromLog([dive(null), dive(15, 3)])).toEqual({ rmv: null, bottom: null, dives: 0 });
  });
});
