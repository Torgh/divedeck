import { describe, expect, it } from "vitest";
import { autoDebrief } from "./autoDebrief";
import { typicalLines } from "./typical";
import { ManualDiveError, manualDive, MANUAL_SOURCE } from "./manualDive";
import { analyzeRecord } from "./record";
import { logView } from "./views";

const AT = "2026-12-13T10:00:00.000Z";
const base = { start: "2026-07-02T10:30", maxDepthM: 18, durationMin: 45 };

describe("a dive logged by hand", () => {
  it("keeps what the diver knows, with the details where the app edits them", () => {
    const r = manualDive({ ...base, avgDepthM: 12, tankVolumeL: 12, startBar: 200, endBar: 70, gas: { o2: 0.32, he: 0 }, site: " Koparki ", buddy: "Ola" }, AT, "a".repeat(24));
    expect(r).toMatchObject({ id: "a".repeat(24), source: { sha256: MANUAL_SOURCE }, details: { site: "Koparki", buddy: "Ola", tankVolumeL: 12 } });
    expect(r.dive).toMatchObject({ start: "2026-07-02T10:30:00", maxDepthM: 18, durationS: 2700, manual: true, avgDepthM: 12, samples: [] });
    expect(manualDive(base, AT).id).toMatch(/^[0-9a-f]{24}$/);
    expect(manualDive(base, AT).dive.tanks).toEqual([]);
  });

  it("analyses depth, time and gas, and says the rest can't be checked", () => {
    const { metrics, findings } = analyzeRecord(manualDive({ ...base, avgDepthM: 12, tankVolumeL: 12, startBar: 200, endBar: 70 }, AT));
    // 130 bar × 12 L over 45 min at 12 m on average (2.2 bar): about 15.7 L/min.
    expect(metrics.rmvLMin).toBeCloseTo(15.7, 0);
    expect(findings.map((f) => f.title)).toContain("No profile");
    expect(findings.map((f) => f.title)).not.toEqual(expect.arrayContaining(["Controlled ascent", "Short or missing safety stop"]));
    // Without the average depth, half the max depth stands in.
    expect(analyzeRecord(manualDive({ ...base, tankVolumeL: 12, startBar: 200, endBar: 70 }, AT)).metrics.avgDepthM).toBe(9);
  });

  it("shows in the log like any other dive", () => {
    const view = logView([manualDive(base, AT)]);
    expect(view.dives).toMatchObject([{ maxDepthM: 18, durationMin: 45, score: null, maxAscentRateMMin: null, safetyStopS: null }]);
    expect(view.totals.latestScore).toBeNull();
    // Nothing measured: no verdict on the ascent or the stop, no goal, no point on their charts.
    expect(typicalLines(view.dives[0])).toEqual([]);
    expect(view.goals).toEqual([]);
    expect(view.progress.filter((p) => p.metric !== "rmvLMin").every((p) => p.points.length === 0)).toBe(true);
  });

  it("gets a debrief that doesn't praise or blame what nobody measured", () => {
    const text = autoDebrief(analyzeRecord(manualDive(base, AT)).metrics);
    expect(text).not.toMatch(/ascent|safety stop|steady/i);
  });

  it("refuses values that can't be a dive", () => {
    for (const bad of [
      { ...base, start: "yesterday" },
      { ...base, maxDepthM: 0 },
      { ...base, durationMin: 2000 },
      { ...base, avgDepthM: 30 },
      { ...base, startBar: 50, endBar: 100 },
    ]) expect(() => manualDive(bad, AT)).toThrow(ManualDiveError);
  });
});
