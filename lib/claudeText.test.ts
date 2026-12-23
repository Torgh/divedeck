import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { diveText, logText } from "./claudeText";
import { fingerprint } from "./dive";
import { newRecord } from "./record";
import { parseUddf } from "./uddf";
import { diveView, logView } from "./views";

const records = parseUddf(new Uint8Array(fs.readFileSync(path.resolve(__dirname, "..", "examples", "spring-2026.uddf")))).map((d) =>
  newRecord(fingerprint(d), d, "spring.uddf", "0".repeat(64), "2026-11-01T10:00:00.000Z"),
);
records[0].details = { buddy: "Ola", notes: "Cold hands", site: "Koparki", ballastKg: 8, weighting: "heavy" };

describe("a question for the Claude app", () => {
  it("goes with the dive's figures, the buddy and notes only when asked for", () => {
    const view = diveView(records, records[0].id)!;
    const text = diveText(view, { question: " Why? ", personal: false, lang: "en" });
    expect(text.startsWith("Why?\n")).toBe(true);
    expect(text).toContain("Koparki");
    expect(text).toContain("8 kg, felt: heavy");
    expect(text).toContain("## Profile");
    expect(text).not.toMatch(/Ola|Cold hands|null|undefined|NaN/);
    expect(diveText(view, { question: "?", personal: true, lang: "pl" })).toMatch(/Buddy: Ola[\s\S]*Cold hands/);
  });

  it("goes with the latest dives and the trends", () => {
    const text = logText(logView(records), { question: "How am I doing?", personal: false, lang: "en" });
    expect(text).toContain(`${records.length} dives`);
    expect(text).toContain("- #1 ");
    expect(text).not.toMatch(/Ola|null|undefined|NaN/);
  });
});
