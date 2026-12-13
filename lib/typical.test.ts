import { describe, expect, it } from "vitest";
import { nextDiveFocus, typicalLines } from "./typical";
import type { DiveRow } from "./views";

const row = (over: Partial<DiveRow>): DiveRow => ({ maxDepthM: 18, rmvLMin: 14, maxAscentRateMMin: 8, safetyStopS: 200, ...over }) as DiveRow;

describe("typical values for the first dives", () => {
  it("put the latest dive next to the usual range", () => {
    expect(typicalLines(row({}))).toEqual([
      { metric: "rmvLMin", value: 14, verdict: "good" },
      { metric: "maxAscentRateMMin", value: 8, verdict: "good" },
      { metric: "safetyStopS", value: 200, verdict: "good" },
    ]);
    expect(typicalLines(row({ rmvLMin: 18, maxAscentRateMMin: 12, safetyStopS: 100 })).map((l) => l.verdict)).toEqual(["ok", "ok", "ok"]);
    expect(typicalLines(row({ rmvLMin: 26, maxAscentRateMMin: 20, safetyStopS: 30 })).map((l) => l.verdict)).toEqual(["work", "work", "work"]);
    // A shallow dive needs no stop; a 2 m one says nothing about ascents; no tank, no RMV.
    expect(typicalLines(row({ maxDepthM: 6, rmvLMin: null })).map((l) => l.metric)).toEqual(["maxAscentRateMMin"]);
    expect(typicalLines(row({ maxDepthM: 2, rmvLMin: null }))).toEqual([]);
  });

  it("pick one thing for the next dive", () => {
    expect(nextDiveFocus(row({ rmvLMin: 18, maxAscentRateMMin: 20 }))).toBe("maxAscentRateMMin");
    expect(nextDiveFocus(row({ rmvLMin: 18 }))).toBe("rmvLMin");
    expect(nextDiveFocus(row({ maxDepthM: 2, rmvLMin: null }))).toBe("fillTank");
    expect(nextDiveFocus(row({}))).toBe("keepGoing");
  });
});
