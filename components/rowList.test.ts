import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Every .tsx under the folders the pages are built from. */
const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? sources(p) : p.endsWith(".tsx") ? [p] : [];
  });

describe("one list style", () => {
  it("lists one thing per line with .row-list, not the old one-off classes", () => {
    const css = readFileSync("app/globals.css", "utf8");
    expect(css).toContain(".row-list {");
    const old = ["app", "components", "mobile/src"].flatMap(sources).filter((f) => /className="(bin-list|logged|gear-list)"/.test(readFileSync(f, "utf8")));
    expect(old).toEqual([]);
    expect(css).not.toMatch(/\.bin-list|ul\.logged|ul\.gear-list/);
  });
});
