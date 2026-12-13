import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Measure } from "./Measure";

const html = (text: string) => renderToStaticMarkup(createElement(Measure, { text }));

describe("Measure", () => {
  it("keeps the numbers and makes the units small", () => {
    expect(html("39.2 m")).toBe('<span class="measure">39.2<span class="unit"> m</span></span>');
    expect(html("2 h 14 min")).toBe('<span class="measure">2<span class="unit"> h </span>14<span class="unit"> min</span></span>');
  });

  it("keeps a grouped number whole and leaves text without digits as it is", () => {
    expect(html("1 234 L")).toBe('<span class="measure">1 234<span class="unit"> L</span></span>');
    expect(html("–")).toBe('<span class="measure"><span class="unit">–</span></span>');
  });
});
