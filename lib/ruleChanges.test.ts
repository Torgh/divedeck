import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { fingerprint } from "./dive";
import { manualDive } from "./manualDive";
import { analyzeRecord, type DiveRecord, newRecord } from "./record";
import { parseUddf } from "./uddf";
import { RULE_CHANGES, rescoredBy } from "./ruleChanges";
import { diveView, logView } from "./views";

const BEFORE = "2026-12-01T10:00:00.000Z";
const AFTER = "2026-12-20T10:00:00.000Z";

/** A dive whose last 3 m went up at 12 m/min: the final-ascent rule changes its findings. */
function fastEnd(importedAt: string, id: string): DiveRecord {
  const r = manualDive({ start: "2026-07-02T10:30", maxDepthM: 18, durationMin: 45 }, importedAt, id);
  r.importedAt = importedAt;
  return r;
}

describe("rule changes that re-score old dives", () => {
  const rule = RULE_CHANGES[0];
  const m = analyzeRecord(fastEnd(BEFORE, "a".repeat(24))).metrics;

  it("name a dive imported before the rule when the rule changes it", () => {
    const hit = { ...m, finalAscentRateMMin: 12 };
    expect(rescoredBy(fastEnd(BEFORE, "a".repeat(24)), hit)).toEqual([rule.id]);
    expect(rescoredBy(fastEnd(AFTER, "a".repeat(24)), hit)).toEqual([]); // scored with it from the start
    expect(rescoredBy(fastEnd(BEFORE, "a".repeat(24)), { ...m, finalAscentRateMMin: 4 })).toEqual([]);
    expect(rescoredBy(fastEnd(BEFORE, "a".repeat(24)), { ...m, finalAscentRateMMin: undefined as unknown as number })).toEqual([]);
  });

  it("show on the dive and in the log", () => {
    const records = [fastEnd(BEFORE, "a".repeat(24)), fastEnd(AFTER, "b".repeat(24))];
    // A dive logged by hand has no profile: no final ascent, so nothing re-scored.
    expect(diveView(records, "a".repeat(24))?.rescored).toEqual([]);
    expect(logView(records).ruleChanges).toEqual([{ id: rule.id, since: rule.since, dives: [] }]);
  });

  it("list the dives each rule re-scored, by their number in the log", () => {
    const dives = parseUddf(fs.readFileSync("examples/spring-2026.uddf")).map((d, i) => newRecord(fingerprint(d), d, "s.uddf", "x", i < 2 ? BEFORE : AFTER));
    // The first two were imported before the rule, and both came up the last 3 m faster than 6 m/min.
    expect(logView(dives).ruleChanges[0].dives).toEqual([1, 2]);
    expect(diveView(dives, dives[0].id)?.rescored).toEqual(["finalAscent"]);
    expect(diveView(dives, dives[2].id)?.rescored).toEqual([]);
  });
});
