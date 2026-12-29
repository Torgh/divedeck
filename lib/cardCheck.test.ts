import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cardState, isReady, isToCheck, planChanges } from "./cardCheck";
import { fingerprint } from "./dive";
import { emptyKit, type Kit } from "./kit";
import { type DiveRecord, RECORD_FORMAT } from "./record";
import { mergeTripPlan, type TripPlan, type TripPlanInput } from "./trip";
import { firstChecks, tripRow, tripView } from "./tripViews";
import { parseUddf } from "./uddf";

const records: DiveRecord[] = parseUddf(fs.readFileSync(path.join(__dirname, "..", "examples", "summer-2026.uddf"))).map((dive, i) => ({
  format: RECORD_FORMAT,
  version: 1,
  id: fingerprint(dive),
  importedAt: `2026-10-24T10:00:0${i}.000Z`,
  updatedAt: "2026-10-24T10:00:00.000Z",
  source: { fileName: "summer.uddf", sha256: "0".repeat(64), uddfId: dive.uddfId },
  parserVersion: 2,
  dive,
  details: {},
  review: null,
}));
const lastDay = records.map((r) => r.dive.start!.slice(0, 10)).sort().at(-1)!;
const plus = (days: number) => new Date(Date.parse(`${lastDay}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const TODAY = new Date(`${plus(2)}T09:00:00Z`);

type Card = TripPlanInput["dives"][number];
const save = (saved: TripPlan | undefined, card: Partial<Card>, now = "T1") => mergeTripPlan(saved, { id: "t", name: "Trip", dives: [{ itemId: "a", title: "Reef", ...card }] }, now);

describe("a verdict and the plan it was given for", () => {
  const ready = save(undefined, { date: plus(10), site: "Blue Hole", maxDepthM: 18, gas: "air", verdict: "ready", verdictSummary: "Fine.", prepMarkdown: "Go." });

  it("holds while the plan stays the same, however it is written", () => {
    const same = save(ready, { date: plus(10), site: " blue  hole", maxDepthM: 18, gas: "Air", dives: 1, startTime: "09:30" }, "T2");
    expect(planChanges(same.dives[0])).toEqual([]);
    expect(cardState(same.dives[0])).toBe("ready");
  });

  it("no longer counts once the dive is planned deeper, however often the trip is sent since", () => {
    const deeper = save(ready, { date: plus(10), site: "Blue Hole", maxDepthM: 40, gas: "air" }, "T2");
    const again = save(deeper, { date: plus(10), site: "Blue Hole", maxDepthM: 40, gas: "air" }, "T3");
    for (const plan of [deeper, again]) {
      expect(planChanges(plan.dives[0])).toEqual([{ part: "maxDepthM", from: 18, to: 40 }]);
      expect(tripRow(plan, TODAY)).toMatchObject({ readyCards: 0, toCheck: 1 });
    }
    // Back at the old depth it is the plan it was given for again.
    expect(cardState(save(again, { date: plus(10), site: "Blue Hole", maxDepthM: 18, gas: "air" }, "T4").dives[0])).toBe("ready");
    expect(cardState(save(again, { date: plus(10), site: "Blue Hole", maxDepthM: 40, gas: "air", verdict: "check" }, "T4").dives[0])).toBe("check");
  });

  it("notices it for a verdict saved before DiveDeck kept what it was for", () => {
    const old = structuredClone(ready);
    delete old.dives[0].preparedFor;
    expect(cardState(old.dives[0])).toBe("ready");
    expect(cardState(save(old, { date: plus(10), site: "Blue Hole", maxDepthM: 40, gas: "air" }, "T2").dives[0])).toBe("changed");
  });

  it("goes with the preparation when both are removed", () => {
    expect(save(ready, { verdict: "", prepMarkdown: "" }, "T2").dives[0].preparedFor).toBeUndefined();
  });
});

describe("the first check", () => {
  const view = (card: Partial<Card>, kit: Kit = emptyKit(), log = records) => tripView([save(undefined, { date: plus(10), maxDepthM: 12, gas: "air", ...card })], log, "t", TODAY, "en", kit)!;
  const reasons = (...args: Parameters<typeof view>) => view(...args).dives[0].check.reasons.join(" | ");

  it("is fine for a dive like those in the log, and counts as ready without a companion", () => {
    const v = view({});
    expect(v.dives[0]).toMatchObject({ state: "firstReady", check: { status: "ready", reasons: [] } });
    expect(v).toMatchObject({ readyCards: 1, toCheck: 0, toPrepare: 0 });
  });

  it("says nothing without a depth or without dives in the log", () => {
    expect(view({ maxDepthM: undefined }).dives[0].state).toBe("none");
    expect(view({}, emptyKit(), []).dives[0].state).toBe("none");
  });

  it("names what is past the diver's cards, gas, experience and documents", () => {
    const kit: Kit = { ...emptyKit(), certs: [{ id: "c", level: "ow" }], documents: [{ id: "d", kind: "insurance", name: "DAN", expires: plus(5) }] };
    expect(reasons({ maxDepthM: 25 }, kit)).toMatch(/certification cards allow \(18 m\).*DAN runs out/);
    expect(reasons({ maxDepthM: 40, gas: "EAN32" })).toMatch(/ppO2.*no nitrox card/);
    expect(reasons({ maxDepthM: 60 })).toMatch(/Deeper than/);
    expect(reasons({ gas: "nitrox" }, { ...emptyKit(), certs: [{ id: "n", level: "nitrox" }] })).toMatch(/mix isn't known/);
    expect(reasons({ date: plus(300) })).toMatch(/refresher/);
  });

  it("asks for a refresher only before the first day of diving", () => {
    const plan = mergeTripPlan(undefined, { id: "t", name: "Trip", dives: [1, 2].map((n) => ({ itemId: `d${n}`, title: "Reef", date: plus(300 + n), maxDepthM: 12, gas: "air" })) }, "T1");
    expect(tripView([plan], records, "t", TODAY)!.dives.map((d) => d.state)).toEqual(["firstCheck", "firstReady"]);
  });

  it("gives way to the companion's verdict, and isn't made for a trip that is over", () => {
    expect(view({ maxDepthM: 60, verdict: "ready" }).dives[0].state).toBe("ready");
    const over = save(undefined, { date: plus(-300), maxDepthM: 90 });
    expect(tripRow(over, TODAY, firstChecks(records, emptyKit(), TODAY)(over)).toCheck).toBe(0);
  });

  it("sorts every state into ready, to check or neither", () => {
    expect((["changed", "ready", "check", "prepared", "firstReady", "firstCheck", "none"] as const).map((s) => [isReady(s), isToCheck(s)])).toEqual([
      [false, true],
      [true, false],
      [false, true],
      [true, false],
      [true, false],
      [false, true],
      [false, false],
    ]);
  });
});

describe("flying after the dives as logged", () => {
  const start = (r: DiveRecord) => r.dive.start!;
  const last = records.reduce((a, b) => (start(b) > start(a) ? b : a));
  const trip = (time: string) => mergeTripPlan(undefined, { id: "t", name: "Trip", flights: [{ date: plus(1), time }], dives: [{ itemId: "a", title: "Reef", date: lastDay, startTime: "06:00" }] }, "T1");

  it("counts from the last logged dive, not from the plan", () => {
    const f = tripView([trip("08:00")], records, "t", TODAY)!.flight!;
    const end = new Date(Date.parse(`${start(last).slice(0, 19)}Z`) + last.dive.durationS * 1000).toISOString().slice(0, 16);
    expect(f).toMatchObject({ logged: true, lastDiveEnd: end, timeAssumed: false });
  });
});
