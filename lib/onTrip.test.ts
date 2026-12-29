import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { fingerprint } from "./dive";
import { manualDive } from "./manualDive";
import { diveStreak, flightAhead, noFlyFromLog, stillToFill } from "./onTrip";
import { newRecord } from "./record";
import { mergeTripPlan, type TripFlight } from "./trip";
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

  describe("the flight ahead", () => {
    const trip = (...flights: TripFlight[]) => [mergeTripPlan(undefined, { id: "t", name: "Malta", flights, dives: [{ itemId: "a", title: "A", date: "2027-03-02" }] }, AT)];
    const now = "2027-03-02T12:00";

    it("says what is left before it, and when to be out of the water", () => {
      const flight = { date: "2027-03-03", time: "14:20" };
      expect(flightAhead(trip(flight), [dive("2027-03-02T09:00")], now)).toEqual({
        tripId: "t", trip: "Malta", flight, departs: "2027-03-03T14:20", timeAssumed: false, marginHours: 16.5, surfaceBy: "2027-03-02T20:20",
      });
    });

    it("says how much too soon it is, and gives no time to surface that has passed", () => {
      const f = flightAhead(trip({ date: "2027-03-02", time: "18:00" }), [dive("2027-03-02T09:00")], now)!;
      expect(f).toMatchObject({ marginHours: -3.8, surfaceBy: null });
    });

    it("counts a flight without a time from the start of its day", () => {
      expect(flightAhead(trip({ date: "2027-03-03" }), [dive("2027-03-02T09:00")], now)).toMatchObject({ departs: "2027-03-03T00:00", timeAssumed: true });
      expect(flightAhead(trip({ date: "2027-03-02" }), [dive("2027-03-02T09:00")], now)).toMatchObject({ departs: now });
    });

    it("leaves out the flight there, a past one, and one more than three days away", () => {
      expect(flightAhead(trip({ date: "2027-03-01", time: "08:00" }), [], "2027-02-28T12:00")).toBeNull();
      expect(flightAhead(trip({ date: "2027-03-02", time: "08:00" }, { date: "2027-03-09", time: "08:00" }), [], now)).toBeNull();
    });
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
