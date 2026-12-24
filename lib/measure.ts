/**
 * Showing a quantity in the diver's units. Everything is stored and analysed in metric (m, bar, °C,
 * litres); only what the pages show is converted. ppO2 stays in bar in both systems, as divers read it.
 */

export type UnitSystem = "metric" | "imperial";
export type Quantity = "depth" | "pressure" | "temperature" | "volume" | "speed" | "flow" | "weight";

const FT_PER_M = 3.28084;
const PSI_PER_BAR = 14.5038;
const CUFT_PER_L = 0.0353147;
const LB_PER_KG = 2.20462;

interface Unit {
  unit: string;
  from: (metric: number) => number;
  /** Decimals when the caller doesn't ask for its own (imperial numbers are read rounder). */
  digits: number;
}

const UNITS: Record<UnitSystem, Record<Quantity, Unit>> = {
  metric: {
    depth: { unit: "m", from: (v) => v, digits: 1 },
    pressure: { unit: "bar", from: (v) => v, digits: 0 },
    temperature: { unit: "°C", from: (v) => v, digits: 1 },
    volume: { unit: "L", from: (v) => v, digits: 1 },
    speed: { unit: "m/min", from: (v) => v, digits: 1 },
    flow: { unit: "L/min", from: (v) => v, digits: 1 },
    weight: { unit: "kg", from: (v) => v, digits: 1 },
  },
  imperial: {
    depth: { unit: "ft", from: (v) => v * FT_PER_M, digits: 0 },
    pressure: { unit: "psi", from: (v) => v * PSI_PER_BAR, digits: 0 },
    temperature: { unit: "°F", from: (v) => (v * 9) / 5 + 32, digits: 0 },
    volume: { unit: "cu ft", from: (v) => v * CUFT_PER_L, digits: 1 },
    speed: { unit: "ft/min", from: (v) => v * FT_PER_M, digits: 0 },
    // Surface gas, so litres convert to cubic feet like a volume.
    flow: { unit: "cu ft/min", from: (v) => v * CUFT_PER_L, digits: 2 },
    weight: { unit: "lb", from: (v) => v * LB_PER_KG, digits: 0 },
  },
};

export const isUnitSystem = (value: unknown): value is UnitSystem => value === "metric" || value === "imperial";

export function unitOf(quantity: Quantity, system: UnitSystem): string {
  return UNITS[system][quantity].unit;
}

export function convert(quantity: Quantity, metric: number, system: UnitSystem): number {
  return UNITS[system][quantity].from(metric);
}

/** The other way: what the diver typed in their units, in metric. */
export function toMetric(quantity: Quantity, value: number, system: UnitSystem): number {
  const zero = convert(quantity, 0, system);
  const metric = (value - zero) / (convert(quantity, 1, system) - zero);
  return system === "metric" ? value : Math.round(metric * 1000) / 1000;
}

/** A metric number as it stands in a field the diver types in: in their units, without the unit. */
export function toField(quantity: Quantity, metric: number, system: UnitSystem, digits = digitsFor(quantity, system)): string {
  return String(Number(convert(quantity, metric, system).toFixed(digits)));
}

/** A typed number, with a comma or a point; null when it isn't one. */
export function readNumber(text: string): number | null {
  const n = Number(text.trim().replace(",", "."));
  return text.trim() && Number.isFinite(n) ? n : null;
}

/** Typed fields after the diver switched units: those with a quantity converted, the rest (and what isn't a number) as typed. */
export function restate<T extends object>(fields: T, quantities: Partial<Record<string, Quantity>>, from: UnitSystem, to: UnitSystem): T {
  if (from === to) return fields;
  return Object.fromEntries(
    Object.entries(fields).map(([k, v]) => {
      const quantity = quantities[k];
      const n = quantity && typeof v === "string" ? readNumber(v) : null;
      return [k, quantity && n !== null ? toField(quantity, toMetric(quantity, n, from), to) : v];
    }),
  ) as T;
}

/**
 * Tanks sold by the cubic feet of gas they hold when full, by the litres of water they take: what every
 * calculation here needs. The name can be typed instead of the litres.
 */
export const NAMED_TANKS: Record<string, number> = { AL40: 5.7, AL63: 9, AL80: 11.1, HP80: 10.2, HP100: 12.9, HP120: 15.3, LP85: 13 };

/** "12", "11,1" or "AL80", in litres; null when it is neither. */
export function readTankL(text: string): number | null {
  return NAMED_TANKS[text.toUpperCase().replace(/[\s-]/g, "")] ?? readNumber(text);
}

/** Metric numbers keep the decimals the caller asks for; imperial ones use their own rounding. */
export function digitsFor(quantity: Quantity, system: UnitSystem, metricDigits?: number): number {
  return system === "metric" && metricDigits !== undefined ? metricDigits : UNITS[system][quantity].digits;
}

/**
 * A range with its unit once: "1–35 m", "to 35 m", "from 5 m"; null when neither end is known.
 * `number` formats a converted number with the given decimals (the pages' number format).
 */
export function formatRange(
  quantity: Quantity,
  min: number | null | undefined,
  max: number | null | undefined,
  system: UnitSystem,
  number: (value: number, digits: number) => string,
  words: { to: (value: string) => string; from: (value: string) => string } = { to: (v) => `to ${v}`, from: (v) => `from ${v}` },
): string | null {
  const known = (v: number | null | undefined): v is number => v !== null && v !== undefined && Number.isFinite(v);
  const digits = digitsFor(quantity, system, 0);
  const text = (v: number) => number(convert(quantity, v, system), digits);
  const unit = unitOf(quantity, system);
  if (known(min) && known(max)) return min === max ? `${text(max)} ${unit}` : `${text(min)}–${text(max)} ${unit}`;
  if (known(max)) return words.to(`${text(max)} ${unit}`);
  if (known(min)) return words.from(`${text(min)} ${unit}`);
  return null;
}
