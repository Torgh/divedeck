import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { tabFromHash, Tabs } from "./Tabs";

const tabs = [{ id: "analysis", label: "Analysis" }, { id: "went", label: "How it went", dot: true }, { id: "details", label: "Details" }];

describe("Tabs", () => {
  it("opens the tab a link points at, or one holding it, else the first", () => {
    expect(tabFromHash("#details", tabs)).toBe("details");
    expect(tabFromHash("#details-h", tabs)).toBe("details");
    expect(tabFromHash("#conditions", tabs, { conditions: "went" })).toBe("went");
    expect(tabFromHash("#card-c1", tabs, { "card-*": "went" })).toBe("went");
    expect(tabFromHash("", tabs)).toBe("analysis");
    expect(tabFromHash("#nowhere", tabs)).toBe("analysis");
  });

  it("renders a tab list and the open panel", () => {
    const html = renderToStaticMarkup(createElement(Tabs, { tabs, label: "The dive" } as Parameters<typeof Tabs>[0], ((tab: string) => `panel ${tab}`) as never));
    expect(html).toContain('role="tablist" aria-label="The dive"');
    expect(html).toContain('aria-selected="true" aria-controls="panel-analysis"');
    expect(html).toContain('class="tab-dot"');
    expect(html).toContain("panel analysis");
  });
});
