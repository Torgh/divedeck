import { describe, expect, it } from "vitest";
import { translator } from "@/lib/i18n";
import { headline, scoreInDebrief, worstFinding } from "./DiveSummary";

const of = (...severities: string[]) => severities.map((severity) => ({ severity })) as Parameters<typeof headline>[0];

describe("the verdict", () => {
  it("leads with the most serious finding", () => {
    expect(worstFinding(of("good", "warning", "critical"))?.severity).toBe("critical");
    expect(worstFinding(of("info", "warning"))?.severity).toBe("warning");
    expect(worstFinding(of("good", "info"))).toBeNull();
  });

  it("finds the score a debrief names, and no other figure", () => {
    expect(scoreInDebrief("## Dive\n**Ocena: 65/100** – balast trafiony")).toBe(65);
    expect(scoreInDebrief("Score 100 / 100")).toBe(100);
    expect(scoreInDebrief("187 → 29 bar, 34.5 m")).toBeNull();
  });
});

describe("headline", () => {
  it("says a dive is clean only when no remark stands beside it", () => {
    expect(headline(of("good", "good"), translator("en"))).toBe("A clean dive: nothing to watch.");
    expect(headline(of("info", "good"), translator("en"))).toBe("A good dive, with 1 small remark.");
    expect(headline(of("info", "info"), translator("pl"))).toBe("Dobre nurkowanie, 2 drobne uwagi.");
    expect(headline(of("warning", "info"), translator("en"))).toBe("1 thing to watch. And 1 small remark.");
  });
});
