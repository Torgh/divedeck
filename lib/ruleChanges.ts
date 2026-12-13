/**
 * Changes to how dives are analysed and scored. A dive's score is worked out again on every read, so
 * a new rule changes old dives' scores without the diver doing anything: this list says which rule
 * did it, on the dive and once after an update.
 */

import { type DiveMetrics, FINAL_ASCENT_INFO_M_MIN } from "./analysis";
import type { DiveRecord } from "./record";

export interface RuleChange {
  /** Names its texts: rules.<id>.title and rules.<id>.detail. */
  id: "finalAscent";
  /** When it reached the app (UTC): dives imported before then were scored without it. */
  since: string;
  /** Whether the rule changes this dive's findings or score. */
  affects: (m: DiveMetrics) => boolean;
}

/** Oldest first. */
export const RULE_CHANGES: RuleChange[] = [
  { id: "finalAscent", since: "2026-12-13T13:10:00Z", affects: (m) => (m.finalAscentRateMMin ?? 0) > FINAL_ASCENT_INFO_M_MIN },
];

/** The rules that re-scored this dive since it was imported, oldest first. */
export function rescoredBy(record: DiveRecord, metrics: DiveMetrics, changes = RULE_CHANGES): RuleChange["id"][] {
  return changes.filter((c) => record.importedAt < c.since && c.affects(metrics)).map((c) => c.id);
}
