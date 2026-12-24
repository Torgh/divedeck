import { describe, expect, it } from "vitest";
import { latestOnly } from "./useLive";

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
