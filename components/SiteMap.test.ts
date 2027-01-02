import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { fitZoom, placeLabels, scaleBar, SiteMap } from "./SiteMap";

describe("the scale without a map", () => {
  it("is a round distance that fits, shorter away from the equator", () => {
    // At zoom 0 a tile's 256 pixels are the whole equator.
    const world = scaleBar(0, 0, 64);
    expect(world.metres).toBe(10_000_000);
    expect(world.px).toBeCloseTo(63.9, 1);
    for (const z of [2, 7, 13]) {
      const { metres, px } = scaleBar(50, z);
      expect([1, 2, 5]).toContain(Number(String(metres)[0]));
      expect(px).toBeGreaterThan(40);
      expect(px).toBeLessThanOrEqual(110);
    }
  });
});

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

  it("fits a phone's narrow map: zoomed out for the pins, names kept inside", () => {
    const pins = [{ lat: 54.3, lng: 22.8 }, { lat: 28.5, lng: 34.5 }];
    expect(fitZoom(pins, 320, 240)).toBeLessThan(fitZoom(pins, 960, 420));
    expect(placeLabels([[300, 100]], ["Koparki"], 320)[0]?.anchor).toBe("end");
  });
});
