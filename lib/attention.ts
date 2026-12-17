/**
 * What needs the diver's attention, one line each, the most urgent first: the dashboard's strip on
 * top, each line leading to the card or page that sorts it out.
 */

import { type Severity, TREND_MIN_DEPTH_M } from "./analysis";
import type { ClockFinding } from "./clockCheck";
import type { Drill } from "./drills";
import type { KitReminder } from "./kitReminders";

/** How many of the latest real dives the safety line looks at. */
export const SAFETY_RECENT = 3;

/** A dive as the safety line reads it. */
export interface SafetyDive {
  id: string;
  seq: number;
  leftOut: boolean;
  maxDepthM: number;
  worstSeverity: Severity;
}

export type AttentionItem =
  | { kind: "safety"; seqs: number[]; of: number; id: string }
  | { kind: "clock"; dives: number }
  | { kind: "service"; late: boolean; name: string; date: string }
  | { kind: "document"; late: boolean; name: string; docKind?: string; date: string }
  | { kind: "todos"; dives: number }
  | { kind: "refresher"; months: number }
  | { kind: "drills"; drills: Drill[] };

/** Late or wrong first (a time that can't be right, an expired document), then soon, then what's worth doing. */
export function attentionItems(input: {
  dives?: SafetyDive[];
  clock?: ClockFinding[];
  reminders?: KitReminder[];
  todoDives?: number;
  daysSinceLastDive?: number | null;
  refresherDays?: number;
  drills?: Drill[];
}): AttentionItem[] {
  const items: AttentionItem[] = [];
  // A safety problem (a tank nearly empty, a fast ascent, a missed stop) on a recent dive comes first.
  const recent = (input.dives ?? []).filter((d) => !d.leftOut && d.maxDepthM >= TREND_MIN_DEPTH_M).slice(-SAFETY_RECENT);
  const critical = recent.filter((d) => d.worstSeverity === "critical");
  if (critical.length) items.push({ kind: "safety", seqs: critical.map((d) => d.seq), of: recent.length, id: critical[critical.length - 1].id });
  const reminders = input.reminders ?? [];
  const reminder = (r: KitReminder): AttentionItem =>
    r.kind === "service" ? { kind: "service", late: r.late, name: r.name, date: r.date } : { kind: "document", late: r.late, name: r.name, docKind: r.docKind, date: r.date };
  if (input.clock?.length) items.push({ kind: "clock", dives: input.clock.length });
  items.push(...reminders.filter((r) => r.late).map(reminder));
  items.push(...reminders.filter((r) => !r.late).map(reminder));
  const days = input.daysSinceLastDive ?? null;
  if (days !== null && input.refresherDays && days >= input.refresherDays) items.push({ kind: "refresher", months: Math.floor(days / 30) });
  if (input.todoDives) items.push({ kind: "todos", dives: input.todoDives });
  if (input.drills?.length) items.push({ kind: "drills", drills: input.drills });
  return items;
}

/** Whether a line is a warning (late, wrong) rather than a reminder. */
export const isWarning = (item: AttentionItem) => item.kind === "safety" || item.kind === "clock" || item.kind === "refresher" || ((item.kind === "service" || item.kind === "document") && item.late);
