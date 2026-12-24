/**
 * How much lead a diver needs with a gear set in a given water: neutral at the safety stop (5 m) with
 * an empty BCD, a normal breath and the tank down to its reserve. Each part's buoyancy is estimated
 * from what the kit says (a measured figure always wins), then corrected by the diver's own dives: the
 * lead they carried and how it felt. A planning aid, not a replacement for a weight check in the water.
 */

import { type Lang, type T, translate, translator } from "./i18n";
import type { DiveRecord, Weighting } from "./record";
import { effectiveDive } from "./record";
import { type GearItem, type GearSet, type Kit, WATER_DENSITY, type Water, waterOf } from "./kit";

/** kg/L. Body fat and fat-free mass (Siri), neoprene's solid rubber, lead. */
const FAT_DENSITY = 0.9007;
const LEAN_DENSITY = 1.1;
const RUBBER_DENSITY = 1.23;
const LEAD_DENSITY = 11.34;
/** Air at the surface, kg/L. */
const AIR_KG_PER_L = 0.001225;
/** Share of a wetsuit's foam that is gas when new; old neoprene loses some of it. */
const FOAM_GAS = 0.75;
const FOAM_LOSS_PER_YEAR = 0.03;
const FOAM_LOSS_MAX = 0.3;
/** The weight check: the safety stop, the tank at its reserve. */
export const CHECK_DEPTH_M = 5;
export const RESERVE_BAR = 50;
/** Height when it isn't known (for the body's surface and the lungs), flagged as assumed. */
const DEFAULT_HEIGHT_CM = 175;
/** Body fat when it isn't known, flagged as assumed. */
const DEFAULT_BODY_FAT = 0.2;
/** How much a dive's feeling moves the lead it should have had, kg. */
const FEEL_KG: Record<Weighting, number> = { veryLight: 3, light: 1.5, ok: 0, heavy: -1.5, veryHeavy: -3 };

/** A full suit's 80 %: the torso's share, and the arms' and legs'. */
const TORSO = 0.35;
const LIMBS = 0.45;
/** Share of the body's surface each piece of neoprene covers. */
const COVER: Partial<Record<GearItem["kind"], number>> = { suit: 0.8, hood: 0.06, gloves: 0.05, boots: 0.06 };

export interface Part {
  label: string;
  /** The piece of gear; none for the diver. */
  itemId?: string;
  /** Buoyancy at the check: positive floats, negative sinks. */
  kg: number;
  /** Taken from a typical value, not from the diver's kit. */
  assumed: boolean;
  /** Yours, a typical figure, or not known at all (a camera housing can float a kilogram or more). */
  status: "yours" | "typical" | "unknown";
  why: string;
}

export interface Confidence {
  level: "low" | "medium" | "high";
  /** 0–100, for a meter. */
  score: number;
  reasons: string[];
}

/** Tanks dive centres usually rent out, for a trip where the diver doesn't bring their own. */
export const RENTAL_TANKS = {
  "aluminium-11": { name: "Rental aluminium 11.1 L (AL80)", short: "rental aluminium 11 L", material: "aluminium", volumeL: 11.1 },
  "steel-12": { name: "Rental steel 12 L", short: "rental steel 12 L", material: "steel", volumeL: 12 },
} as const satisfies Record<string, { name: string; short: string; material: GearItem["material"]; volumeL: number }>;
export type RentalTank = keyof typeof RENTAL_TANKS;
export const RENTAL_TANK_IDS = Object.keys(RENTAL_TANKS) as RentalTank[];

/** The set with a rental tank in place of its own tank (or added, when it has none). */
export function withRentalTank(kit: Kit, set: GearSet, tank: RentalTank, lang: Lang = "en"): { kit: Kit; set: GearSet } {
  const rental = RENTAL_TANKS[tank];
  const item: GearItem = { id: `rental-${tank}`, name: translate(lang, `weighting.rental.${tank}.name`), kind: "tank", material: rental.material, volumeL: rental.volumeL };
  const others = set.itemIds.filter((id) => kit.items.find((i) => i.id === id)?.kind !== "tank");
  return { kit: { ...kit, items: [...kit.items, item] }, set: { ...set, itemIds: [...others, item.id] } };
}

/** One logged dive as the correction reads it. */
export interface CalibrationDive {
  id: string;
  start: string | null;
  set: { id: string; name: string };
  /** Dived with the set asked about (not only its suit). */
  sameSet: boolean;
  water: Water;
  ballastKg: number;
  weighting: Weighting;
  /** The lead this dive says the asked-about set needs in the asked-about water, kg. */
  suggestsKg: number;
  /** Left out of the correction by the diver. */
  ignored: boolean;
}

export interface WeightingEstimate {
  set: { id: string; name: string } | null;
  /** The rental tank counted instead of the set's own, if one. */
  rentalTank: RentalTank | null;
  water: Water;
  density: number;
  /** Lead to carry, rounded to 0.5 kg; null without the diver's body mass. */
  leadKg: number | null;
  /** Before rounding and before the diver's own correction; negative when the kit alone sinks. */
  modelKg: number | null;
  parts: Part[];
  /** From the diver's dives with this kind of kit: how far the model was off, on average. */
  calibration: { dives: number; offsetKg: number } | null;
  /** Each dive that could correct the estimate, newest first, the ones the diver left out included. */
  calibrationDives: CalibrationDive[];
  /** What would make the estimate better, most useful first. */
  missing: string[];
  confidence: Confidence;
}

const round = (v: number, step = 0.1) => Math.round(v / step) * step;
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Mosteller: body surface area, m², from height (cm) and mass (kg). */
export const bodySurface = (heightCm: number, massKg: number) => Math.sqrt((heightCm * massKg) / 3600);

/** Average air in the lungs while breathing from a regulator, L: the functional residual capacity by height, plus half a breath. */
const lungAir = (heightCm: number) => Math.max(2.2, 0.035 * heightCm - 3);

/** Neoprene: foam whose gas shrinks with pressure (Boyle), on part of the body's surface. */
function neoprene(item: GearItem, surfaceM2: number, density: number, pressureBar: number, heightAssumed: boolean, t: T): Part | null {
  const cover = COVER[item.kind];
  if (!cover || !item.thicknessMm) return null;
  // m² × mm = L; a 3/2 suit has its torso and its limbs at different thicknesses.
  const split = item.kind === "suit" && item.thicknessLimbsMm !== undefined;
  const volumeL = split ? surfaceM2 * (TORSO * item.thicknessMm + LIMBS * item.thicknessLimbsMm!) : surfaceM2 * cover * item.thicknessMm;
  const gas = FOAM_GAS * (1 - Math.min(FOAM_LOSS_MAX, (item.ageYears ?? 0) * FOAM_LOSS_PER_YEAR));
  const mass = volumeL * (1 - gas) * RUBBER_DENSITY;
  const squeezed = volumeL * (1 - gas) + (volumeL * gas) / pressureBar;
  return {
    label: item.name,
    itemId: item.id,
    kg: squeezed * density - mass,
    assumed: heightAssumed,
    status: heightAssumed ? "typical" : "yours",
    why:
      (split
        ? t("weighting.why.neopreneSplit", { torso: item.thicknessMm, limbs: item.thicknessLimbsMm! })
        : t("weighting.why.neoprene", { mm: item.thicknessMm, pct: Math.round(cover * 100) })) +
      (item.ageYears ? t("weighting.why.age", { n: item.ageYears }) : "") +
      t("weighting.why.squeezed", { depth: CHECK_DEPTH_M }),
  };
}

/** One piece of gear's buoyancy at the check. */
function part(item: GearItem, surfaceM2: number | null, density: number, pressureBar: number, heightAssumed: boolean, t: T): Part {
  if (item.kind === "tank") {
    const volume = item.volumeL;
    const empty =
      item.emptyBuoyancyKg ?? (volume ? (item.material === "aluminium" ? 0.16 : item.material === "carbon" ? 0.25 : -0.12) * volume : null);
    const gas = volume ? volume * RESERVE_BAR * AIR_KG_PER_L : 0;
    return {
      label: item.name,
      itemId: item.id,
      kg: (empty ?? -1.5) - gas,
      assumed: item.emptyBuoyancyKg === undefined,
      status: item.emptyBuoyancyKg === undefined ? "typical" : "yours",
      why:
        (item.emptyBuoyancyKg !== undefined
          ? t("weighting.why.tankYours")
          : t("weighting.why.tankTypical", { material: t(`weighting.material.${item.material ?? "none"}`), volume: volume ?? "?" })) +
        (volume ? t("weighting.why.tankGas", { kg: r1(gas), bar: RESERVE_BAR }) : ""),
    };
  }
  const typical = (kg: number, why: string): Part => ({ label: item.name, itemId: item.id, kg, assumed: true, status: "typical", why });
  if (item.buoyancyKg !== undefined) return { label: item.name, itemId: item.id, kg: item.buoyancyKg, assumed: false, status: "yours", why: t("weighting.why.measured") };
  if (item.kind === "suit" && item.suitType === "drysuit") {
    const thick = /thick|heavy|400|300|gruby/i.test(item.undergarment ?? "");
    return typical(thick ? 7 : 4, t(thick ? "weighting.why.drysuitThick" : "weighting.why.drysuitLight"));
  }
  if (COVER[item.kind] && surfaceM2) {
    const n = neoprene(item, surfaceM2, density, pressureBar, heightAssumed, t);
    if (n) return n;
  }
  if (item.kind === "bcd") {
    const kg = item.plate === "steel" ? -2.5 : item.plate === "aluminium" ? -1 : 1;
    return typical(kg, t(item.plate === "steel" ? "weighting.why.steelPlate" : item.plate === "aluminium" ? "weighting.why.aluPlate" : "weighting.why.jacket"));
  }
  if (item.kind === "regulator") return typical(-1, t("weighting.why.regulator"));
  // Housings and lights can float or sink by a kilogram or more; small things are about 0.
  if (item.kind === "camera" || item.kind === "light") return { label: item.name, itemId: item.id, kg: 0, assumed: true, status: "unknown", why: t("weighting.why.unknown") };
  return typical(0, t("weighting.why.small"));
}

/** The model alone: everything that floats or sinks, without the lead. */
export function estimateParts(kit: Kit, set: GearSet | null, density: number, lang: Lang = "en"): { parts: Part[]; missing: string[] } {
  const t = translator(lang);
  const { massKg, heightCm, bodyFatPercent } = kit.diver;
  const pressure = 1 + CHECK_DEPTH_M / 10;
  // Without a height, a typical one: the neoprene still counts, flagged as assumed.
  const surface = massKg ? bodySurface(heightCm ?? DEFAULT_HEIGHT_CM, massKg) : null;
  const parts: Part[] = [];
  const missing: string[] = [];
  if (massKg) {
    const fat = (bodyFatPercent ?? DEFAULT_BODY_FAT * 100) / 100;
    const bodyDensity = 1 / (fat / FAT_DENSITY + (1 - fat) / LEAN_DENSITY);
    const lungs = lungAir(heightCm ?? DEFAULT_HEIGHT_CM);
    const youAssumed = bodyFatPercent === undefined || heightCm === undefined;
    parts.push({
      label: t("weighting.you"),
      kg: (massKg / bodyDensity) * density - massKg + lungs * density,
      assumed: youAssumed,
      status: youAssumed ? "typical" : "yours",
      why: t(bodyFatPercent === undefined ? "weighting.why.youAssumed" : "weighting.why.you", { kg: massKg, fat: Math.round(fat * 100), lungs: r1(lungs) }),
    });
  } else missing.push(t("weighting.missing.mass"));
  if (bodyFatPercent === undefined) missing.push(t("weighting.missing.fat"));
  if (heightCm === undefined) missing.push(t("weighting.missing.height"));

  const items = set ? set.itemIds.map((id) => kit.items.find((i) => i.id === id)).filter((i): i is GearItem => !!i) : [];
  for (const item of items) parts.push(part(item, surface, density, pressure, heightCm === undefined, t));
  if (!items.some((i) => i.kind === "suit")) missing.push(t("weighting.missing.suit"));
  if (!items.some((i) => i.kind === "tank")) missing.push(t("weighting.missing.tank"));
  for (const item of items) {
    if (item.kind === "tank" && item.emptyBuoyancyKg === undefined) missing.push(t("weighting.missing.tankEmpty", { name: item.name }));
    if (item.kind === "suit" && item.suitType !== "drysuit" && !item.thicknessMm) missing.push(t("weighting.missing.suitThickness", { name: item.name }));
    if (item.kind === "camera" && item.buoyancyKg === undefined) missing.push(t("weighting.missing.cameraBuoyancy", { name: item.name }));
  }
  return { parts, missing };
}

/** Lead for this much buoyancy; negative when the diver would sink without any (clamped only at the end, so a correction keeps the difference between waters). */
const leadFor = (buoyancy: number, density: number) => buoyancy / (1 - density / LEAD_DENSITY);

/** What each logged dive says the lead should have been, against what the model says for it. */
function calibrate(kit: Kit, records: DiveRecord[], forSet: GearSet | null): { calibration: WeightingEstimate["calibration"]; dives: Omit<CalibrationDive, "suggestsKg">[]; offsets: number[] } {
  const dives: Omit<CalibrationDive, "suggestsKg">[] = [];
  const offsets: number[] = [];
  // The same set counts; another set counts too when it shares the suit (the biggest part).
  const suitOf = (s: GearSet) => s.itemIds.find((id) => kit.items.find((i) => i.id === id)?.kind === "suit");
  for (const r of records) {
    const { gearSetId, ballastKg, weighting, weightingIgnored } = r.details;
    if (!gearSetId || ballastKg === undefined || !weighting) continue;
    const set = kit.sets.find((s) => s.id === gearSetId);
    const water = waterOf(kit, r.details, effectiveDive(r).site);
    if (!set || !water) continue;
    if (forSet && set.id !== forSet.id && suitOf(set) !== suitOf(forSet)) continue;
    const { parts } = estimateParts(kit, set, water.density);
    const model = leadFor(parts.reduce((s, p) => s + p.kg, 0), water.density);
    const offset = ballastKg + FEEL_KG[weighting] - model;
    dives.push({ id: r.id, start: effectiveDive(r).start ?? null, set: { id: set.id, name: set.name }, sameSet: !forSet || set.id === forSet.id, water: water.water, ballastKg, weighting, ignored: !!weightingIgnored });
    offsets.push(offset);
  }
  const counted = offsets.filter((_, i) => !dives[i].ignored);
  const calibration = counted.length ? { dives: counted.length, offsetKg: r1(counted.reduce((a, b) => a + b, 0) / counted.length) } : null;
  return { calibration, dives, offsets };
}

/** Lead as buoyancy: how much the lead in the water sinks, kg. */
export const leadAsBuoyancy = (leadKg: number, density: number) => leadKg * (1 - density / LEAD_DENSITY);

/**
 * Your dives' correction as buoyancy beside the parts, kg: more lead needed than the model says means
 * the kit floats that much more. The parts plus this float as much as the lead sinks.
 */
export const correctionAsBuoyancy = (e: Pick<WeightingEstimate, "calibration" | "density">) => (e.calibration ? leadAsBuoyancy(e.calibration.offsetKg, e.density) : null);

/** A correction this large says the figures of the gear are wrong somewhere, kg of lead. */
export const MODEL_OFF_KG = 3;
/** Then the number rests on the logged dives alone: never "high". */
const MODEL_OFF_SCORE = 60;

/**
 * How far to trust the number: a missing tank, typical figures (the bigger, the less), unknown ones
 * and no dives to correct it all take some away.
 */
export function confidenceOf(parts: Part[], hasTank: boolean, calibration: WeightingEstimate["calibration"], lang: Lang = "en"): Confidence {
  const t = translator(lang);
  let score = 100;
  const reasons: string[] = [];
  if (!hasTank) {
    score -= 35;
    reasons.push(t("weighting.confidence.noTank"));
  }
  // Small things taken as about 0 kg don't move the number enough to count.
  const typical = parts.filter((p) => p.status === "typical" && p.kg !== 0);
  const unknown = parts.filter((p) => p.status === "unknown");
  score -= typical.reduce((s, p) => s + Math.min(12, 4 + 4 * Math.abs(p.kg)), 0) + 12 * unknown.length;
  if (typical.length || unknown.length)
    reasons.push(
      [
        typical.length ? t("weighting.confidence.typical", { n: typical.length }) : null,
        unknown.length ? t("weighting.confidence.unknown", { n: unknown.length }) : null,
      ]
        .filter(Boolean)
        .join(", "),
    );
  if (!calibration) {
    score -= 25;
    reasons.push(t("weighting.confidence.noDives"));
  } else {
    if (calibration.dives < 3) score -= 10;
    reasons.push(t("weighting.confidence.corrected", { n: calibration.dives }));
    if (Math.abs(calibration.offsetKg) >= MODEL_OFF_KG) {
      score = Math.min(score, MODEL_OFF_SCORE);
      reasons.push(t("weighting.confidence.modelOff"));
    }
  }
  score = Math.max(5, Math.min(100, score));
  return { level: score >= 75 ? "high" : score >= 45 ? "medium" : "low", score, reasons };
}

export function estimateWeighting(
  kit: Kit,
  records: DiveRecord[],
  setRef: GearSet | null,
  water: Water,
  density = WATER_DENSITY[water],
  rentalTank: RentalTank | null = null,
  lang: Lang = "en",
): WeightingEstimate {
  const t = translator(lang);
  // A rental tank replaces the set's own; the diver's dives still correct the rest as they are.
  const swapped = setRef && rentalTank ? withRentalTank(kit, setRef, rentalTank, lang) : null;
  const { parts, missing: found } = estimateParts(swapped?.kit ?? kit, swapped?.set ?? setRef, density, lang);
  const rental = swapped ? rentalTank! : null;
  const missing = rental
    ? [
        t("weighting.missing.rental", { tank: t(`weighting.rental.${rental}.short`) }),
        ...found.filter((m) => !m.startsWith(`${t(`weighting.rental.${rental}.name`)}:`)),
      ]
    : found;
  const { calibration, dives, offsets } = calibrate(kit, records, setRef);
  if (!calibration) missing.push(t("weighting.missing.dives"));
  const model = kit.diver.massKg ? leadFor(parts.reduce((s, p) => s + p.kg, 0), density) : null;
  const calibrationDives = dives
    .map((d, i) => ({ ...d, suggestsKg: model === null ? d.ballastKg + FEEL_KG[d.weighting] : r1(Math.max(0, model + offsets[i])) }))
    .sort((a, b) => (b.start ?? "").localeCompare(a.start ?? ""));
  return {
    set: setRef ? { id: setRef.id, name: setRef.name } : null,
    rentalTank: swapped ? rentalTank : null,
    water,
    density,
    leadKg: model === null ? null : round(Math.max(0, model + (calibration?.offsetKg ?? 0)), 0.5),
    modelKg: model === null ? null : r1(model),
    parts: parts.map((p) => ({ ...p, kg: r1(p.kg) })),
    calibration,
    calibrationDives,
    missing,
    confidence: confidenceOf(parts, !!swapped || !!setRef?.itemIds.some((id) => kit.items.find((i) => i.id === id)?.kind === "tank"), calibration, lang),
  };
}
