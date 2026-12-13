import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { fingerprint } from "./dive";
import { manualDive } from "./manualDive";
import { diveStreak, noFlyFromLog, stillToFill } from "./onTrip";
import { newRecord } from "./record";
import { parseUddf } from "./uddf";

const AT = "2026-12-13T10:00:00.000Z";
let n = 0;
const dive = (start: string, minutes = 50) => manualDive({ start, maxDepthM: 18, durationMin: minutes }, AT, String(++n).padStart(24, "0"));

describe("on a dive trip", () => {
  it("says when to fly from the dives of the last 48 hours", () => {
    expect(noFlyFromLog([dive("2027-03-02T09:00")], "2027-03-02T12:00")).toEqual({
      lastDiveEnd: "2027-03-02T09:50", neededHours: 12, reason: "single", flyFrom: "2027-03-02T21:50", hoursLeft: 9.8,
    });
    expect(noFlyFromLog([dive("2027-03-01T09:00"), dive("2027-03-02T09:00")], "2027-03-02T12:00")).toMatchObject({ reason: "repetitive", neededHours: 18, flyFrom: "2027-03-03T03:50" });
    expect(noFlyFromLog([dive("2027-02-20T09:00")], "2027-03-02T12:00")).toBeNull();
    // A dive later than now (a wrong clock) doesn't count.
    expect(noFlyFromLog([dive("2027-03-02T15:00")], "2027-03-02T12:00")).toBeNull();
  });

  it("asks for 24 hours after a decompression dive", () => {
    const deco = parseUddf(fs.readFileSync("fixtures/uddf/shearwater-style.uddf")).map((d) => newRecord(fingerprint(d), d, "d.uddf", "x", AT))[0];
    // The computer asked for a stop at 3 m: a decompression dive.
    deco.dive.samples[Math.floor(deco.dive.samples.length / 2)].decoDepthM = 3;
    const day = deco.dive.start!.slice(0, 10);
    expect(noFlyFromLog([deco], `${day}T23:59`)).toMatchObject({ reason: "deco", neededHours: 24 });
  });

  it("counts days of diving in a row and advises a rest day after four", () => {
    const days = ["2027-03-01", "2027-03-02", "2027-03-03", "2027-03-04"].map((d) => dive(`${d}T09:00`));
    expect(diveStreak(days, "2027-03-04")).toEqual({ days: 4, divesToday: 1, restAdvised: true });
    expect(diveStreak(days, "2027-03-05")).toEqual({ days: 4, divesToday: 0, restAdvised: true });
    expect(diveStreak(days.slice(2), "2027-03-04")).toEqual({ days: 2, divesToday: 1, restAdvised: false });
    expect(diveStreak(days, "2027-03-07").days).toBe(0);
  });

  it("lists the last day's dives still missing the lead and how they felt", () => {
    const filled = dive("2027-03-02T09:00");
    filled.details = { ballastKg: 6, weighting: "ok", feltTemp: "ok" };
    const half = dive("2027-03-02T14:00");
    half.details = { ballastKg: 6 };
    const left = dive("2027-03-02T15:00");
    left.details = { leaveOut: true };
    const old = dive("2027-02-27T09:00");
    expect(stillToFill([old, filled, half, left], "2027-03-02T20:00")).toEqual([{ id: half.id, seq: 3, missing: ["weighting", "warmth"] }]);
  });
});
