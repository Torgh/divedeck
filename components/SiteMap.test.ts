import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { placeLabels, SiteMap } from "./SiteMap";

describe("pin labels", () => {
  it("writes a name right of its pin, left near the edge, and skips one that would cover another", () => {
    const labels = placeLabels(
      [
        [100, 100],
        [600, 200],
        [104, 104],
        [100, 160],
      ],
      ["Sail Rock", "Chumphon", "Twins", "Deepspot"],
    );
    expect(labels[0]).toEqual({ x: 111, y: 104.5, anchor: "start" });
    expect(labels[1]).toEqual({ x: 589, y: 204.5, anchor: "end" });
    expect(labels[2]).toBeNull();
    expect(labels[3]?.anchor).toBe("start");
  });

  it("drops a label with no room on either side", () => {
    expect(placeLabels([[10, 50]], ["A very long dive site name indeed, it goes on and on and on and on and on and on and on and on and on"])).toEqual([null]);
  });

  it("draws the names on the map, smaller when asked", () => {
    const html = renderToStaticMarkup(createElement(SiteMap, { label: "Map", small: true, pins: [{ key: "d", name: "Deepspot", lat: 51.98, lng: 20.52, href: "#d" }] }));
    expect(html).toContain('class="site-map small"');
    expect(html).toContain('class="site-pin-label">Deepspot</text>');
  });
});
