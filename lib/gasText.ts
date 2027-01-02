import type { T } from "./i18n";

/** A gas as the diver reads it: "Air" and "air" are both "Air", and "Powietrze" in Polish; mixes stay as they are. */
export function gasText(gas: string, t: T): string {
  const name = gas.trim().toLowerCase();
  return name === "air" ? t("gasName.air") : name === "oxygen" ? t("gasName.oxygen") : gas;
}

export const gasesText = (gases: string[], t: T): string => gases.map((g) => gasText(g, t)).join(", ");
