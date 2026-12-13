import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AttentionStrip } from "./AttentionStrip";

describe("AttentionStrip", () => {
  it("writes one linked line per item, warnings marked", () => {
    const html = renderToStaticMarkup(
      createElement(AttentionStrip, {
        items: [
          { kind: "clock", dives: 2 },
          { kind: "document", late: true, name: "", docKind: "medical", date: "2026-12-01" },
          { kind: "todos", dives: 1 },
        ],
        href: (i) => `#${i.kind}`,
      }),
    );
    expect(html).toContain('<li class="warn"><a href="#clock">2 dive times can&#x27;t be right');
    expect(html).toContain("Dive medical expired on");
    expect(html).toContain('<li><a href="#todos">1 dive is missing details</a></li>');
    expect(renderToStaticMarkup(createElement(AttentionStrip, { items: [], href: () => "" }))).toBe("");
  });
});
