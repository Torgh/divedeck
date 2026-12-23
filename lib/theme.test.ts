import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseTheme, THEME_SCRIPT } from "./theme";

const css = "\n" + readFileSync("app/globals.css", "utf8").replace(/\r\n/g, "\n");

/** The custom properties of every rule with exactly this selector, in order. */
function tokens(selector: string): Record<string, string>[] {
  return css
    .split(`${selector} {`)
    .slice(1)
    .map((rest) => Object.fromEntries([...rest.slice(0, rest.indexOf("}")).matchAll(/--([\w-]+): ([^;]+);/g)].map((m) => [m[1], m[2]])));
}
const light = Object.assign({}, ...tokens("\n:root")) as Record<string, string>;
const bySystem = tokens(':root:where(:not([data-theme="light"]))');
const chosen = tokens(':root[data-theme="dark"]');
const dark = { ...light, ...Object.assign({}, ...chosen) } as Record<string, string>;

type Rgb = number[];
function rgb(color: string, under: Rgb = [255, 255, 255]): Rgb {
  if (color.startsWith("#")) return [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const [r, g, b, a] = color.match(/[\d.]+/g)!.map(Number);
  return [r, g, b].map((c, i) => c * a + under[i] * (1 - a));
}
function luminance(c: Rgb) {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: Rgb, b: Rgb) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("theme", () => {
  it("reads the kept choice, the system's otherwise", () => {
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme(null)).toBe("system");
    expect(parseTheme("purple")).toBe("system");
  });

  it("is set before the first paint on the phone as on the web", () => {
    expect(readFileSync("mobile/index.html", "utf8")).toContain(`<script>${THEME_SCRIPT}</script>`);
  });

  it("has the same dark colours by the system and by choice", () => {
    expect(chosen.length).toBe(2);
    expect(bySystem).toEqual(chosen);
  });

  it.each([
    ["light", light],
    ["dark", dark],
  ])("keeps %s text readable (4.5:1) and fields visible (3:1)", (_, c) => {
    const surface = rgb(c.surface);
    for (const text of ["fg", "fg-2", "muted", "accent", "accent-2", "good-text", "warning-text", "critical", "info"])
      for (const on of ["bg", "surface", "raised"]) expect(contrast(rgb(c[text]), rgb(c[on])), `${text} on ${on}`).toBeGreaterThanOrEqual(4.5);
    for (const [text, wash] of [["good-text", "good-wash"], ["warning-text", "warning-wash"], ["accent", "accent-wash"], ["floats-text", "floats-wash"], ["sinks-text", "sinks-wash"]])
      expect(contrast(rgb(c[text]), rgb(c[wash], surface)), `${text} on ${wash}`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(rgb(c["on-accent"]), rgb(c.accent)), "on-accent").toBeGreaterThanOrEqual(4.5);
    for (const mark of ["field", "series-1", "series-2"]) expect(contrast(rgb(c[mark]), surface), mark).toBeGreaterThanOrEqual(3);
  });
});
