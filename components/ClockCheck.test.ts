import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ClockCheck, PRESETS_MIN, presetLabel } from "./ClockCheck";

describe("clock presets", () => {
  it("labels a shift as a button says it", () => {
    expect(PRESETS_MIN.map(presetLabel)).toEqual(["−1 h", "+1 h", "−2 h"]);
    expect(presetLabel(-90)).toBe("−1:30 h");
  });

  it("offers the one-tap shifts for a slipped clock, and typing for a reset one", () => {
    const html = renderToStaticMarkup(
      createElement(ClockCheck, {
        findings: [
          { id: "a", seq: 4, start: "2027-03-01T10:00", issue: "future" },
          { id: "b", seq: 5, start: "1999-12-31T23:00", issue: "reset" },
        ],
        onFixed: () => {},
      }),
    );
    expect(html.match(/−1 h/g)).toHaveLength(1);
    expect(html).toContain("Other…");
    expect(html.match(/placeholder="-1:00"/g)).toHaveLength(1);
    expect(renderToStaticMarkup(createElement(ClockCheck, { findings: [], onFixed: () => {} }))).toBe("");
  });
});
