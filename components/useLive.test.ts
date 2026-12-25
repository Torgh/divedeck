import { describe, expect, it } from "vitest";
import { latestOnly, whileShown } from "./useLive";

describe("whileShown", () => {
  it("holds the connection only while the page is on screen, and opens a new one when it is back", () => {
    const listeners = new Set<() => void>();
    const page = { visibilityState: "hidden", addEventListener: (_: string, f: () => void) => listeners.add(f), removeEventListener: (_: string, f: () => void) => listeners.delete(f) };
    const turn = (state: string) => {
      page.visibilityState = state;
      for (const f of listeners) f();
    };
    let opened = 0;
    let closed = 0;
    const live = whileShown(() => (opened++, { close: () => void closed++ }), page as never);
    live.start();
    expect(opened).toBe(0);
    turn("visible");
    turn("visible");
    expect([opened, closed]).toEqual([1, 0]);
    turn("hidden");
    expect([opened, closed]).toEqual([1, 1]);
    turn("visible");
    live.stop();
    expect([opened, closed, listeners.size]).toEqual([2, 2, 0]);
  });
});

describe("latestOnly", () => {
  it("drops an answer that comes after a newer request, or after the page is gone", () => {
    const requests = latestOnly();
    const english = requests.start();
    const polish = requests.start();
    expect(english()).toBe(false);
    expect(polish()).toBe(true);
    requests.drop();
    expect(polish()).toBe(false);
  });
});
