import { describe, expect, it } from "vitest";
import { chartKey, nearestIndex, niceTicks, placeBandLabel } from "./LineChart";

describe("chart helpers", () => {
  it("picks round tick values", () => {
    expect(niceTicks(0, 39.2)).toEqual([0, 10, 20, 30, 40]);
    expect(niceTicks(0.21, 1.61)).toEqual([0, 0.5, 1, 1.5, 2]);
    expect(niceTicks(12, 31)).toEqual([10, 15, 20, 25, 30, 35]);
    expect(niceTicks(0, 100, 4)).toEqual([0, 25, 50, 75, 100]);
    expect(niceTicks(5, 5)).toEqual([5]);
  });

  it("reads values with the keys, and chooses a stretch with Shift", () => {
    const at: Parameters<typeof chartKey>[1] = { hover: 5, anchor: null, count: 50, chooses: true };
    const press = (key: string, state: Partial<typeof at> = {}, shiftKey = false) => chartKey({ key, shiftKey }, { ...at, ...state });
    expect(press("ArrowRight")).toEqual({ hover: 6, anchor: null });
    expect(press("ArrowRight", { hover: null })).toEqual({ hover: 0, anchor: null });
    expect(press("ArrowLeft", { hover: 0 })).toEqual({ hover: 0, anchor: null });
    expect(press("PageUp")).toEqual({ hover: 15, anchor: null });
    expect(press("End")).toEqual({ hover: 49, anchor: null });

    expect(press("ArrowRight", {}, true)).toEqual({ hover: 6, anchor: 5, range: [5, 6] });
    expect(press("PageUp", { hover: 6, anchor: 5 }, true)).toEqual({ hover: 16, anchor: 5, range: [5, 16] });
    // Back past where it started: the other way round.
    expect(press("ArrowLeft", { hover: 6, anchor: 5 }, true)).toEqual({ hover: 5, anchor: 5, range: null });
    expect(press("Home", { hover: 6, anchor: 5 }, true)).toEqual({ hover: 0, anchor: 5, range: [0, 5] });
    expect(press("Escape", { hover: 6, anchor: 5 })).toEqual({ hover: null, anchor: null, range: null });

    // A chart with nothing to choose, other keys, and no values.
    expect(press("ArrowRight", { chooses: false }, true)).toEqual({ hover: 15, anchor: null });
    expect(press("Tab")).toBeNull();
    expect(press("End", { count: 0 })).toBeNull();
  });

  it("finds the nearest x", () => {
    const x = [0, 1, 2, 4, 8];
    expect(nearestIndex(x, -5)).toBe(0);
    expect(nearestIndex(x, 2.9)).toBe(2);
    expect(nearestIndex(x, 3.1)).toBe(3);
    expect(nearestIndex(x, 100)).toBe(4);
    expect(nearestIndex([7], 3)).toBe(0);
  });
});

describe("placeBandLabel", () => {
  const plot = { left: 44, right: 640, top: 12, bottom: 220 };
  const label = "Safety stop";

  it("starts at the band when nothing is in the way", () => {
    expect(placeBandLabel({ x0: 100, x1: 160 }, label, [], plot)).toEqual({ x: 100, y: 26, anchor: "start" });
  });

  it("goes to the bottom when the line runs along the top, as in a safety stop", () => {
    const line: [number, number][] = [[44, 200], [480, 200], [510, 40], [570, 40], [580, 12]];
    expect(placeBandLabel({ x0: 510, x1: 570 }, label, line, plot)).toEqual({ x: 510, y: 214, anchor: "start" });
  });

  it("stays on the chart near its right edge", () => {
    const line: [number, number][] = [[44, 100], [620, 100], [640, 12]];
    const at = placeBandLabel({ x0: 590, x1: 630 }, label, line, plot);
    expect(at.anchor).toBe("end");
    expect(at.x).toBe(630);
  });

  it("takes the clearest place when none is free", () => {
    const line: [number, number][] = [[44, 22], [640, 22], [44, 205], [640, 205]];
    expect(placeBandLabel({ x0: 100, x1: 160 }, label, line, plot).y).toBe(214);
  });

  it("keeps off a gas switch's line when there is another place", () => {
    const at = placeBandLabel({ x0: 300, x1: 360 }, label, [], plot, [320]);
    expect(at).toEqual({ x: 300, y: 26, anchor: "start" });
    expect(placeBandLabel({ x0: 300, x1: 360 }, label, [], plot, [364])).toEqual({ x: 360, y: 26, anchor: "end" });
  });
});
