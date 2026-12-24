import { describe, expect, it } from "vitest";
import { textChunks } from "./textChunks";

describe("a long text in pieces", () => {
  it("joins back to the same text, never cutting a character in two", () => {
    const text = "Hańcza 🤿🐢 ".repeat(50);
    for (const size of [2, 3, 7, 1000]) {
      const pieces = [...textChunks(text, size)];
      expect(pieces.join("")).toBe(text);
      for (const p of pieces) expect(new TextDecoder().decode(new TextEncoder().encode(p))).toBe(p);
    }
  });

  it("writes an empty file for an empty text", () => {
    expect([...textChunks("")]).toEqual([""]);
  });
});
