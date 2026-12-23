import { describe, expect, it } from "vitest";
import { merge3, sameJson } from "./merge3";

describe("merging two copies changed apart", () => {
  it("compares content, not the order of keys or fields left undefined", () => {
    expect(sameJson({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1, d: undefined })).toBe(true);
    expect(sameJson([1, 2], [2, 1])).toBe(false);
    expect(sameJson([1], { 0: 1 })).toBe(false);
  });

  it("takes each side's own changes, and the later one where both changed", () => {
    const base = { site: "A", buddy: "Ola", notes: "x" };
    const mine = { site: "B", buddy: "Ola", notes: "mine" };
    const theirs = { site: "A", notes: "theirs", tank: 12 };
    expect(merge3(base, mine, theirs, true)).toEqual({ site: "B", notes: "mine", tank: 12 });
    expect(merge3(base, mine, theirs, false)).toEqual({ site: "B", notes: "theirs", tank: 12 });
  });

  it("merges lists of texts as sets", () => {
    expect(merge3(["a", "b"], ["b", "c"], ["a", "b", "d"], true)).toEqual(["b", "d", "c"]);
    expect(merge3(undefined, ["a"], ["b"], true)).toEqual(["b", "a"]);
    expect(merge3(["a"], undefined, ["a", "b"], true)).toEqual(["b"]);
    expect(merge3(["a"], ["a", "b"], undefined, true)).toEqual(["b"]);
    expect(merge3(["a", "b"], ["a"], ["b"], true)).toEqual([]);
    expect(merge3(["a", "b"], undefined, ["a"], true)).toBeUndefined();
  });

  it("merges lists of things by their id, name or link", () => {
    const base = [{ id: "1", done: false }, { id: "2", done: false }];
    const mine = [{ id: "1", done: true }, { id: "2", done: false }, { id: "3", done: false }];
    const theirs = [{ id: "1", done: false, note: "n" }];
    expect(merge3(base, mine, theirs, true)).toEqual([{ id: "1", done: true, note: "n" }, { id: "3", done: false }]);
  });

  it("takes one whole list when its entries can't be told apart", () => {
    expect(merge3([1], [1, 2], [1, 3], true)).toEqual([1, 2]);
    expect(merge3([{ name: "a" }], [{ name: "a" }, { name: "a", x: 1 }], [], false)).toEqual([]);
  });

  it("never mixes two gases", () => {
    expect(merge3({ o2: 0.21, he: 0 }, { o2: 0.32, he: 0 }, { o2: 0.21, he: 0.35 }, true)).toEqual({ o2: 0.32, he: 0 });
  });
});
