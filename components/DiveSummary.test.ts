import { describe, expect, it } from "vitest";
import { translator } from "@/lib/i18n";
import { headline } from "./DiveSummary";

const of = (...severities: string[]) => severities.map((severity) => ({ severity })) as Parameters<typeof headline>[0];

describe("headline", () => {
  it("says a dive is clean only when no remark stands beside it", () => {
    expect(headline(of("good", "good"), translator("en"))).toBe("A clean dive: nothing to watch.");
    expect(headline(of("info", "good"), translator("en"))).toBe("A good dive, with 1 small remark.");
    expect(headline(of("info", "info"), translator("pl"))).toBe("Dobre nurkowanie, 2 drobne uwagi.");
    expect(headline(of("warning", "info"), translator("en"))).toBe("1 thing to watch.");
  });
});
