/**
 * Dive computer clocks go wrong: a flat battery resets them (a dive in 2000), a computer is never
 * set to local time, two computers disagree. Times here are the computer's own, "YYYY-MM-DDTHH:MM".
 */

import { chronological, type DiveRecord } from "./record";

export type ClockIssue = "future" | "reset" | "overlap";

export interface ClockFinding {
  id: string;
  seq: number;
  start: string;
  issue: ClockIssue;
  /** For an overlap: the dive it starts during. */
  during?: number;
}

const ms = (local: string) => Date.parse(`${local.slice(0, 19)}${local.length <= 16 ? ":00" : ""}Z`);

/** Dives whose time can't be right: in the future, before 2000 (a reset clock), or starting during another. */
export function clockFindings(records: DiveRecord[], now: string): ClockFinding[] {
  const out: ClockFinding[] = [];
  const log = chronological(records);
  let previous: { seq: number; end: number } | null = null;
  log.forEach((r, i) => {
    const start = r.dive.start;
    if (!start) return;
    const seq = i + 1;
    const t = ms(start);
    if (start < "2000-01-02") out.push({ id: r.id, seq, start, issue: "reset" });
    else if (t > ms(now) + 3_600_000) out.push({ id: r.id, seq, start, issue: "future" });
    else if (previous && t < previous.end) out.push({ id: r.id, seq, start, issue: "overlap", during: previous.seq });
    previous = { seq, end: t + r.dive.durationS * 1000 };
  });
  return out;
}

/** The start moved by whole minutes, keeping its form ("…T10:00" or "…T10:00:00"). */
export function shiftStart(start: string, minutes: number): string {
  const moved = new Date(ms(start) + minutes * 60_000).toISOString();
  return moved.slice(0, start.length >= 19 ? 19 : 16);
}

/** The most a correction may move a dive: two days (a wrong date as well as a time zone). */
export const MAX_SHIFT_MIN = 2 * 24 * 60;

/** Moves the dive's start, remembering the total shift on the dive so it can be undone. */
export function applyClockShift(record: DiveRecord, minutes: number): void {
  if (!Number.isInteger(minutes) || Math.abs(minutes) > MAX_SHIFT_MIN || !minutes) throw new RangeError(`A clock correction is whole minutes, up to ${MAX_SHIFT_MIN} either way.`);
  if (!record.dive.start) throw new RangeError("The dive has no time to correct.");
  record.dive.start = shiftStart(record.dive.start, minutes);
  const total = (record.details.clockShiftMin ?? 0) + minutes;
  if (total) record.details.clockShiftMin = total;
  else delete record.details.clockShiftMin;
}

/** A shift as "+1:30" or "-0:45". */
export function formatShift(minutes: number): string {
  const m = Math.abs(minutes);
  return `${minutes < 0 ? "-" : "+"}${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}
