import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SaveError, type SaveState, SaveStatus } from "./SaveStatus";

const status = (state: SaveState) => renderToStaticMarkup(createElement(SaveStatus, { state }));
const error = (state: SaveState) => renderToStaticMarkup(createElement(SaveError, { state }));

describe("save feedback", () => {
  it("says it is saving, then saved, in a live region", () => {
    expect(status({ kind: "saving" })).toContain("Saving…");
    expect(status({ kind: "saved" })).toContain("Saved ✓");
    expect(status({ kind: "idle" })).toBe('<span class="save-status" role="status" aria-live="polite"></span>');
  });

  it("shows why a save failed, and nothing otherwise", () => {
    expect(error({ kind: "failed", message: "Offline" })).toContain("Not saved: Offline");
    expect(error({ kind: "saved" })).toBe("");
  });
});
