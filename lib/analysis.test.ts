import { describe, expect, it } from "vitest";
import { analyzeDive, ascentRateSeries, bottomPhaseRmv, cnsRatePerMin, countSawtooth, finalAscentRate, type HistoryEntry, progressInsights, trend } from "./analysis";
import type { Dive } from "./dive";

const ramp = (t0: number, t1: number, d0: number, d1: number, step = 10): [number, number][] => {
  const out: [number, number][] = [];
  for (let t = t0; t <= t1; t += step) out.push([t, d0 + ((d1 - d0) * (t - t0)) / (t1 - t0)]);
  return out;
};

function makeDive(points: [number, number][], o2 = 0.21): Dive {
  return {
    uddfId: "x",
    number: 1,
    start: null,
    site: null,
    location: null,
    maxDepthM: Math.max(...points.map(([, d]) => d)),
    durationS: points[points.length - 1][0],
    minTempC: null,
    notes: null,
    computer: null,
    gasMixes: { m: { id: "m", name: "gas", o2, he: 0 } },
    tanks: [{ id: "t", mixId: "m", volumeL: 12, startBar: 200, endBar: 80 }],
    samples: points.map(([timeS, depthM]) => ({
      timeS, depthM, tempC: null, pressureBar: null, tankRef: null, mixRef: null,
      ppo2: null, cns: null, ndlS: null, decoDepthM: null, alarms: [],
    })),
  };
}

describe("final ascent", () => {
  const calm = [...ramp(0, 120, 0, 20), ...ramp(130, 1800, 20, 20), ...ramp(1810, 1900, 20, 5), ...ramp(1910, 2100, 5, 5)];
  const titles = (pts: [number, number][]) => analyzeDive(makeDive(pts)).findings.map((f) => `${f.severity} ${f.title}`);

  it("measures the last metres apart, which a 30 s window hides behind the safety stop", () => {
    const dash: [number, number][] = [...calm, [2110, 3], [2115, 1.5], [2120, 0]];
    const { metrics } = analyzeDive(makeDive(dash));
    expect(metrics.finalAscentRateMMin).toBeGreaterThan(14);
    expect(metrics.maxAscentRateMMin).toBeLessThan(10.5);
    expect(titles(dash)).toContain("warning Last metres too fast");
  });

  it("notes a brisk finish, and only notes it when a fast ascent is already reported", () => {
    expect(titles([...calm, ...ramp(2110, 2140, 5, 0)])).toContain("warning Last metres too fast"); // 10 m/min
    expect(titles([...calm, ...ramp(2110, 2150, 5, 0)])).toContain("info Last metres too fast"); // 7.5 m/min
    const rushed: [number, number][] = [...ramp(0, 120, 0, 20), ...ramp(130, 1800, 20, 20), ...ramp(1810, 1870, 20, 0)];
    expect(titles(rushed)).toEqual(expect.arrayContaining(["info Last metres too fast"]));
    expect(titles(rushed)).not.toContain("warning Last metres too fast");
  });

  it("has nothing to say about shallow dives or a log that stops before the surface", () => {
    expect(finalAscentRate([0, 60, 120], [0, 4, 0])).toBeNull();
    expect(finalAscentRate([0, 60, 120, 180], [0, 10, 3, 2])).toBeNull();
    expect(finalAscentRate([0, 60], [10, 10])).toBeNull();
    expect(finalAscentRate([], [])).toBeNull();
    expect(finalAscentRate([0, 60, 120, 130], [0, 10, 3, 1])).toBeCloseTo(12);
  });
});

describe("analyzeDive", () => {
  it("finds no problems on a calm dive with a safety stop", () => {
    const pts = [...ramp(0, 120, 0, 20), ...ramp(130, 1800, 20, 20), ...ramp(1810, 1900, 20, 5), ...ramp(1910, 2100, 5, 5), ...ramp(2110, 2170, 5, 0)];
    const { metrics, findings } = analyzeDive(makeDive(pts));
    expect(metrics.finalAscentRateMMin).toBe(5);
    expect(metrics.maxAscentRateMMin).toBeLessThanOrEqual(10.5);
    expect(metrics.safetyStopS).toBeGreaterThanOrEqual(180);
    expect(findings.filter((f) => f.severity === "critical" || f.severity === "warning")).toEqual([]);
    expect(metrics.score).toBe(100);
  });

  it("handles a dive without samples", () => {
    const dive = { ...makeDive([[0, 0]]), samples: [], maxDepthM: 2, durationS: 60 };
    const { metrics, findings } = analyzeDive(dive);
    expect(metrics.avgDepthM).toBe(1);
    // Unknown, not a perfect ascent and a missed stop.
    expect(metrics).toMatchObject({ noProfile: true, maxAscentRateMMin: null, safetyStopS: null, cnsPercent: null, score: null });
    expect(findings.map((f) => f.title)).toContain("No profile");
    expect(metrics.gases).toEqual(["Air"]);
    expect(ascentRateSeries(dive)).toEqual([]);
  });

  it("uses the CNS clock of the NOAA table", () => {
    expect(cnsRatePerMin(0.4)).toBe(0);
    expect(cnsRatePerMin(0.55)).toBeCloseTo(100 / 720);
    expect(cnsRatePerMin(1.4)).toBeCloseTo(100 / 150);
    expect(cnsRatePerMin(1.8)).toBeCloseTo(100 / 5);
  });

  it("counts sawtooth re-descents", () => {
    expect(countSawtooth([])).toBe(0);
    expect(countSawtooth([0, 20, 15, 20, 15, 20, 0])).toBe(2);
  });
});

describe("progress", () => {
  it("sees improving gas consumption", () => {
    const history: HistoryEntry[] = [24, 23, 21, 19, 17, 16].map((rmvLMin) => ({ rmvLMin, findingTitles: [] }));
    expect(trend(history, "rmvLMin")?.verdict).toBe("improving");
    expect(progressInsights(history).some((f) => f.title.startsWith("Gas consumption") && f.severity === "good")).toBe(true);
  });

  it("needs at least three dives", () => {
    expect(progressInsights([{}])[0].title).toBe("Not enough history yet");
    expect(trend([{ score: 90 }, { score: 80 }], "score")).toBeNull();
    // From no safety stop at all to a long one is an improvement, not "stable".
    const stops = trend([0, 600, 510].map((safetyStopS) => ({ safetyStopS })), "safetyStopS");
    expect(stops).toMatchObject({ verdict: "improving", changePct: 100 });
  });

  it("prints whole-number averages like Python and flags recurring issues", () => {
    const history: HistoryEntry[] = [100, 100, 80, 70].map((score) => ({ score, findingTitles: ["Sawtooth profile"] }));
    const [scoreNote, recurring] = progressInsights(history);
    expect(scoreNote.detail).toBe("Average went from 100 to 75 (-25.0%) across 4 logged dives.");
    expect(recurring.title).toBe("Recurring issue: Sawtooth profile");
    // Not said to come back once the latest dives are clean.
    const clean = [...history, ...[1, 2, 3].map(() => ({ score: 90, findingTitles: [] }))];
    expect(progressInsights(clean, "en", 10).some((f) => f.title.startsWith("Recurring"))).toBe(true);
    expect(progressInsights(clean, "en", 10, 3).some((f) => f.title.startsWith("Recurring"))).toBe(false);
  });

  it("calls a log without changes consistent", () => {
    const history: HistoryEntry[] = [1, 2, 3].map(() => ({ rmvLMin: 18, score: 90, findingTitles: ["Safety stop done"] }));
    expect(progressInsights(history)).toEqual([
      { severity: "info", title: "Consistent performance", detail: "Your key metrics are stable across your logged dives." },
    ]);
  });
});

describe("bottom-phase gas and NDL", () => {
  /** 30 m for 10 min breathing hard (10 bar/min), then 20 min at 10 m breathing calmly (2 bar/min). */
  function hardBottom(): Dive {
    const pts = [...ramp(0, 180, 0, 30), ...ramp(190, 780, 30, 30), ...ramp(790, 960, 30, 10), ...ramp(970, 2160, 10, 10), ...ramp(2170, 2400, 10, 0)];
    const dive = makeDive(pts);
    dive.tanks = [{ id: "t", mixId: "m", volumeL: 15, startBar: 200, endBar: 40 }];
    let bar = 200;
    dive.samples.forEach((s, i) => {
      if (i) bar -= ((s.timeS - dive.samples[i - 1].timeS) / 60) * (s.depthM >= 20 ? 10 : 2);
      s.pressureBar = bar;
    });
    return dive;
  }

  it("measures the RMV at the bottom from the tank pressure there", () => {
    // 10 bar/min × 15 L: 37.9 L/min at the surface from 30 m, a little more with the way down and up below 20 m
    const bottom = bottomPhaseRmv(hardBottom())!;
    expect(bottom).toBeGreaterThan((10 * 15) / (4.013 / 1.013));
    expect(bottom).toBeLessThan(40);
    const { metrics, findings } = analyzeDive(hardBottom());
    expect(metrics.bottomRmvLMin).toBeGreaterThan(metrics.rmvLMin! * 1.2);
    expect(findings.map((f) => f.title)).toContain("Heavy breathing at depth");
  });

  it("reads a transmitter's pressure when its id doesn't match the tank (Shearwater's T1)", () => {
    const dive = hardBottom();
    dive.samples.forEach((s) => (s.tankRef = "T1"));
    expect(bottomPhaseRmv(dive)).toBe(bottomPhaseRmv(hardBottom()));
  });

  it("needs tank pressure samples and a tank volume", () => {
    const dive = hardBottom();
    dive.samples.forEach((s) => (s.pressureBar = null));
    expect(bottomPhaseRmv(dive)).toBeNull();
    const noVolume = hardBottom();
    noVolume.tanks[0].volumeL = null;
    expect(bottomPhaseRmv(noVolume)).toBeNull();
  });

  it("notes an NDL of 3 to 5 minutes and warns under 3", () => {
    const dive = makeDive([...ramp(0, 120, 0, 20), ...ramp(130, 600, 20, 20), ...ramp(610, 800, 20, 0)]);
    const ndl = (ndlS: number) => {
      dive.samples.forEach((s, i) => (s.ndlS = i === 20 ? ndlS : 1200));
      return analyzeDive(dive).findings.find((f) => f.title === "Close to no-deco limit")?.severity;
    };
    expect(ndl(300)).toBe("info");
    expect(ndl(180)).toBe("info");
    expect(ndl(120)).toBe("warning");
    expect(ndl(360)).toBeUndefined();
  });

  it("counts a high RMV and heavy breathing at the bottom once", () => {
    const dive = hardBottom();
    dive.tanks[0].endBar = 10; // more gas used: the whole-dive RMV goes over 25 L/min
    const { metrics, findings } = analyzeDive(dive);
    expect(metrics.rmvLMin).toBeGreaterThan(25);
    const gas = findings.filter((f) => f.title === "High gas consumption" || f.title === "Heavy breathing at depth");
    expect(gas).toHaveLength(1);
    expect(gas[0].detail).toContain(String(metrics.bottomRmvLMin));
  });
});

describe("trends leave out shallow dives", () => {
  it("doesn't compare against a pool session", () => {
    const h: HistoryEntry[] = [
      { maxDepthM: 2.4, rmvLMin: 12 },
      { maxDepthM: 20, rmvLMin: 25 },
      { maxDepthM: 22, rmvLMin: 25 },
      { maxDepthM: 18, rmvLMin: 24.8 },
    ];
    const t = trend(h, "rmvLMin")!;
    expect(t.dives).toBe(3);
    expect(t.verdict).toBe("stable");
    expect(trend(h.slice(0, 3), "rmvLMin")).toBeNull();
  });

  it("nor against a dive the diver left out of the stats", () => {
    const h: HistoryEntry[] = [
      { maxDepthM: 20, rmvLMin: 40, leftOut: true },
      { maxDepthM: 20, rmvLMin: 25 },
      { maxDepthM: 22, rmvLMin: 25 },
      { maxDepthM: 18, rmvLMin: 24.8 },
    ];
    expect(trend(h, "rmvLMin")).toMatchObject({ dives: 3, verdict: "stable" });
  });
});
