import { expect, it } from "vitest";
import { gasesText } from "./gasText";
import { translator } from "./i18n";
import { parseGas } from "./record";

it("names air and oxygen in the diver's language, and reads them back", () => {
  expect(gasesText(["air", "EAN32", "Oxygen"], translator("pl"))).toBe("Powietrze, EAN32, Tlen");
  expect(gasesText(["air"], translator("en"))).toBe("Air");
  for (const lang of ["en", "pl", "es"] as const) expect(gasesText(["Air", "Oxygen"], translator(lang)).split(", ").map((g) => parseGas(g)?.o2)).toEqual([0.21, 1]);
});
