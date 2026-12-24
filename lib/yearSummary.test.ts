import { describe, expect, it } from "vitest";
import { manualDive } from "./manualDive";
import type { DiveDetails } from "./record";
import { divingYears, yearSummary } from "./yearSummary";

const AT = "2026-12-13T10:00:00.000Z";
let n = 0;
const dive = (start: string, site: string, depth: number, minutes: number, details: DiveDetails = {}) => {
  const r = manualDive({ start, maxDepthM: depth, durationMin: minutes, site }, AT, String(++n).padStart(24, "0"));
  r.details = { ...r.details, ...details };
  return r;
};

describe("a year of diving", () => {
  const log = [
    dive("2025-08-01T10:00", "Koparki", 12, 40, { marineLife: ["Perch"] }),
    dive("2026-03-01T10:00", "koparki", 15, 45, { ballastKg: 8, marineLife: ["perch", "Pike"] }),
    dive("2026-03-01T14:00", "Blue Hole", 30, 50, { ballastKg: 7, tags: ["boat"] }),
    dive("2026-07-01T10:00", "Canyon", 25, 55, { ballastKg: 6, tags: ["boat", "night"] }),
    dive("2026-08-01T10:00", "Canyon", 20, 60, { ballastKg: 6 }),
    dive("2026-09-01T10:00", "Pool", 4, 30, { leaveOut: true }),
  ];

  it("lists the years with dives, newest first", () => {
    expect(divingYears(log)).toEqual([2026, 2025]);
  });

  it("adds up the year, what was new and how the diver changed", () => {
    const s = yearSummary(log, 2026);
    expect(s).toMatchObject({ year: 2026, dives: 4, minutes: 210, days: 3, sites: 3, newSites: ["Blue Hole", "Canyon"], species: 2, newSpecies: ["Pike"], tags: { boat: 2, night: 1 } });
    expect(s.deepest).toMatchObject({ seq: 3, maxDepthM: 30 });
    expect(s.longest).toMatchObject({ seq: 5, durationMin: 60 });
    expect(s.lead).toEqual({ first: 7.5, last: 6 });
    // A dip in the pool, first of the year, changes nothing: the dashboard's trends leave it out too.
    const pool = dive("2026-01-05T10:00", "Pool", 2.4, 25, { ballastKg: 1 });
    expect(yearSummary([...log, pool], 2026)).toMatchObject({ dives: 5, lead: { first: 7.5, last: 6 } });
    expect(yearSummary(log, 2020)).toMatchObject({ dives: 0, deepest: null, rmv: null, lead: null });
  });
});
