import { describe, expect, it } from "vitest";
import { matchesDive } from "./diveSearch";
import { errorText } from "./errorText";
import { fold } from "./fold";
import { manualDive, ManualDiveError, refuseFuture, sameTimeDive } from "./manualDive";
import { TripInputError } from "./trip";
import { parseUddf } from "./uddf";
import { logView } from "./views";

const AT = "2026-12-13T10:00:00.000Z";
const record = manualDive({ start: "2026-09-14T09:40", maxDepthM: 30.2, durationMin: 41, site: "Zakrzówek", location: "Kraków", buddy: "Łukasz", gas: { o2: 0.32, he: 0 } }, AT, "a".repeat(24));

describe("searching the log", () => {
  const [dive] = logView([record], "pl").dives;

  it("finds a dive by its place, buddy, date, gas and depth, with or without accents", () => {
    for (const q of ["zakrzowek", "ZAKRZÓWEK", "krakow", "lukasz", "2026-09", "września", "wrz", "ean32", "#1", "30 m", "30m", "lukasz wrzesnia"]) expect([q, matchesDive(dive, q, "pl")]).toEqual([q, true]);
    for (const q of ["hancza", "40 m", "lukasz maja"]) expect([q, matchesDive(dive, q, "pl")]).toEqual([q, false]);
  });

  it("folds the letters accents don't cover", () => expect(fold("Łódź Øresund")).toBe("lodz oresund"));
});

describe("errors in the diver's words", () => {
  it("turns what the file readers and forms refuse into the app's language", () => {
    const thrown = (f: () => unknown) => {
      try {
        f();
      } catch (e) {
        return (e as Error).message;
      }
      throw new Error("nothing thrown");
    };
    const base = { start: "2026-07-02T10:30", maxDepthM: 18, durationMin: 45 };
    const messages = [
      thrown(() => parseUddf("not xml")),
      thrown(() => parseUddf("<a/>")),
      thrown(() => parseUddf("<uddf><profiledata/></uddf>")),
      thrown(() => manualDive({ ...base, maxDepthM: 400 }, AT)),
      thrown(() => refuseFuture("2027-07-02T10:30", AT)),
      new TripInputError("The trip needs a name.").message,
      "Failed to fetch",
    ];
    for (const m of messages) {
      expect(errorText(m, "pl")).not.toBe(m);
      expect(errorText(m, "en")).not.toMatch(/XML|<|350 m\.$/);
    }
    expect(errorText("Couldn't find Hel or Bałtyk on the map. Add the town or region as the dive's location.", "pl")).toContain("Hel or Bałtyk");
    expect(errorText("No API key for Claude API key (Anthropic). Add one in Settings or set ANTHROPIC_API_KEY.", "pl")).toContain("Claude API key (Anthropic)");
    expect(errorText('Can\'t read the gas "nitroxx". Write it like air', "pl")).toContain("nitroxx");
    expect(errorText("There is a dive at that time already: #12.", "es")).toContain("#12");
    expect(errorText("Something new", "pl")).toBe("Something new");
  });
});

describe("a dive logged twice", () => {
  it("is noticed by the time it overlaps", () => {
    expect(sameTimeDive([record], { start: "2026-09-14T09:40", durationMin: 41 })).toBe(1);
    expect(sameTimeDive([record], { start: "2026-09-14T10:00", durationMin: 41 })).toBe(1);
    expect(sameTimeDive([record], { start: "2026-09-14T10:30", durationMin: 41 })).toBeNull();
    expect(sameTimeDive([record], { start: "nonsense", durationMin: 41 })).toBeNull();
  });

  it("can't be in the future, whatever the diver's time zone", () => {
    expect(() => refuseFuture("2026-12-15T10:00", AT)).toThrow(ManualDiveError);
    // Already the 14th in Kiribati (UTC+14).
    expect(() => refuseFuture("2026-12-13T23:30", AT)).not.toThrow();
  });
});
