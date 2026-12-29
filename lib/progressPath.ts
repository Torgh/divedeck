/**
 * Progress beyond the numbers: the next courses with what they ask for, a skills refresher after a
 * long break, and the goals a dive set (its "work on" points) checked on the dives after it.
 */

import { ASCENT_CRIT_M_MIN, type DiveMetrics, FINAL_ASCENT_INFO_M_MIN, SAFETY_STOP_S } from "./analysis";
import { type Cert, type CertLevel } from "./certs";
import { chronological, analyzeRecord, type DiveRecord } from "./record";

/** A course's usual entry requirements (PADI and SSI agree on these; the agency has the last word). */
interface Course {
  id: CertLevel;
  /** Any one of these cards. */
  needs: CertLevel[];
  /** Dives logged, in all. */
  dives?: number;
  /** Dives deeper than 18 m. */
  deepDives?: number;
}

const COURSES: Course[] = [
  { id: "aow", needs: ["ow"] },
  { id: "nitrox", needs: ["ow"] },
  { id: "deep", needs: ["aow"] },
  { id: "rescue", needs: ["aow"] },
  { id: "advancedNitrox", needs: ["nitrox"], dives: 12 },
  { id: "deco", needs: ["advancedNitrox"], dives: 25, deepDives: 10 },
  { id: "divemaster", needs: ["rescue"], dives: 40 },
  { id: "trimix", needs: ["deco"], dives: 50, deepDives: 20 },
];

/** A higher card implies the lower ones it needs (an AOW diver has OW). */
const IMPLIES: Partial<Record<CertLevel, CertLevel[]>> = {
  aow: ["ow"],
  deep: ["aow", "ow"],
  rescue: ["aow", "ow"],
  divemaster: ["rescue", "aow", "ow"],
  instructor: ["divemaster", "rescue", "aow", "ow"],
  advancedNitrox: ["nitrox"],
  deco: ["advancedNitrox", "nitrox"],
  trimix: ["deco", "advancedNitrox", "nitrox"],
};

export interface NextCourse {
  id: CertLevel;
  needs: CertLevel[];
  hasCard: boolean;
  dives: { need: number; have: number } | null;
  deepDives: { need: number; have: number } | null;
  /** Every requirement met: ready to sign up. */
  ready: boolean;
}

/** The levels a diver has, with the ones a higher card implies. */
export const heldLevels = (certs: Cert[]): Set<CertLevel> => new Set(certs.flatMap((c) => [c.level, ...(IMPLIES[c.level] ?? [])]));

/** The courses not held yet whose card requirement is met or one card away, the ready ones first. */
export function nextCourses(certs: Cert[], records: DiveRecord[], divesBefore = 0): NextCourse[] {
  if (!certs.length) return [];
  const held = heldLevels(certs);
  const total = records.length + divesBefore;
  const deep = records.filter((r) => r.dive.maxDepthM > 18).length;
  const out = COURSES.filter((c) => !held.has(c.id)).map((c): NextCourse => {
    const hasCard = c.needs.some((n) => held.has(n));
    const dives = c.dives ? { need: c.dives, have: total } : null;
    const deepDives = c.deepDives ? { need: c.deepDives, have: deep } : null;
    return { id: c.id, needs: c.needs, hasCard, dives, deepDives, ready: hasCard && (!dives || dives.have >= dives.need) && (!deepDives || deepDives.have >= deepDives.need) };
  });
  // One card away: its own needs are held.
  const reachable = out.filter((c) => c.hasCard || c.needs.some((n) => COURSES.find((x) => x.id === n)?.needs.some((m) => held.has(m))));
  return reachable.sort((a, b) => Number(b.ready) - Number(a.ready) || Number(b.hasCard) - Number(a.hasCard));
}

/** Six months without a dive: a refresher (a pool session, a shallow check-out dive) before going deep. */
export const REFRESHER_DAYS = 180;

export function daysSince(date: string | null, today: string): number | null {
  return date ? Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date.slice(0, 10)}T00:00:00Z`)) / 86_400_000) : null;
}

/** A habit a dive's debrief asks to work on, and how to tell from a later dive whether it was done. */
interface Goal {
  id: "ascent" | "finalAscent" | "safetyStop" | "sawtooth";
  /** The dive shows the problem. */
  missed: (m: DiveMetrics) => boolean;
  /** The dive can say anything about it (a 6 m dive needs no safety stop). */
  counts: (m: DiveMetrics) => boolean;
}

const GOALS: Goal[] = [
  { id: "ascent", missed: (m) => (m.maxAscentRateMMin ?? 0) > ASCENT_CRIT_M_MIN || (m.fastAscentSeconds ?? 0) > 20, counts: (m) => !m.noProfile && m.maxDepthM > 3 },
  { id: "finalAscent", missed: (m) => (m.finalAscentRateMMin ?? 0) > FINAL_ASCENT_INFO_M_MIN, counts: (m) => m.finalAscentRateMMin !== undefined && m.finalAscentRateMMin !== null },
  { id: "safetyStop", missed: (m) => (m.safetyStopS ?? 0) < SAFETY_STOP_S, counts: (m) => !m.noProfile && m.maxDepthM >= 10 && !m.hadDeco },
  { id: "sawtooth", missed: (m) => m.sawtoothCount >= 3, counts: (m) => !m.noProfile && m.maxDepthM > 3 },
];

export interface GoalCheck {
  id: Goal["id"];
  /** The dive that last set it (seq). */
  setOn: number;
  /** The dives after it that kept it (the last miss set it, so all since did), oldest first. */
  keptOn: number[];
}

/** Kept on this many dives in a row: a habit, no longer a goal. */
export const GOAL_KEPT = 3;

/**
 * The goals the recent dives set, each checked on the dives after the last one that missed it. A
 * goal kept on GOAL_KEPT dives since is a habit and left out; only goals set in the last 10 dives
 * are kept. Dives left out of the stats and ones without a profile don't count.
 */
export function goalChecks(records: DiveRecord[]): GoalCheck[] {
  const log = chronological(records).map((r, i) => ({ seq: i + 1, m: analyzeRecord(r).metrics, skip: !!r.details.leaveOut }));
  const out: GoalCheck[] = [];
  for (const g of GOALS) {
    let set = -1;
    log.forEach((d, i) => {
      if (!d.skip && g.counts(d.m) && g.missed(d.m)) set = i;
    });
    if (set < 0 || log.length - set > 10) continue;
    const keptOn = log.slice(set + 1).filter((d) => !d.skip && g.counts(d.m)).map((d) => d.seq);
    if (keptOn.length < GOAL_KEPT) out.push({ id: g.id, setOn: log[set].seq, keptOn });
  }
  return out;
}
