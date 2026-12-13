/**
 * The diver's certifications and experience: the cards with their dates, the dives logged before
 * DiveDeck, and the depth the certifications allow, to warn when a dive or a plan goes past it.
 */

/** The common levels, with the depth they allow (recreational agencies agree on these). */
export const CERT_LEVELS = {
  ow: 18,
  aow: 30,
  deep: 40,
  rescue: null,
  nitrox: null,
  advancedNitrox: null,
  deco: 45,
  trimix: 60,
  divemaster: null,
  instructor: null,
  other: null,
} as const satisfies Record<string, number | null>;
export type CertLevel = keyof typeof CERT_LEVELS;
export const CERT_LEVEL_IDS = Object.keys(CERT_LEVELS) as CertLevel[];

export interface Cert {
  id: string;
  level: CertLevel;
  /** "PADI", "SSI", "CMAS"… */
  agency?: string;
  /** The card's number, to show a dive centre. */
  number?: string;
  /** "YYYY-MM-DD". */
  date?: string;
  /** Overrides the level's depth (a CMAS ** card, a course with its own limit). */
  maxDepthM?: number;
  /** The name, for "other" or a speciality. */
  name?: string;
}

export const certDepth = (c: Cert): number | null => c.maxDepthM ?? CERT_LEVELS[c.level] ?? null;

/** The deepest the cards allow, with the card that allows it; null when no card says. */
export function depthLimit(certs: Cert[]): { maxDepthM: number; cert: Cert } | null {
  let best: { maxDepthM: number; cert: Cert } | null = null;
  for (const c of certs) {
    const d = certDepth(c);
    if (d !== null && (!best || d > best.maxDepthM)) best = { maxDepthM: d, cert: c };
  }
  return best;
}

/** Half a metre of grace: a computer's 30.4 m on a 30 m card isn't worth a warning. */
const GRACE_M = 0.5;

/** The limit a depth goes past, or null when it doesn't (or no card sets one). */
export function pastLimit(depthM: number, certs: Cert[]): { maxDepthM: number; cert: Cert } | null {
  const limit = depthLimit(certs);
  return limit && depthM > limit.maxDepthM + GRACE_M ? limit : null;
}
