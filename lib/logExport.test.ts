import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { fingerprint } from "./dive";
import { exportName, logCsv, logUddf } from "./logExport";
import { manualDive } from "./manualDive";
import { newRecord, type DiveRecord } from "./record";
import { parseUddf } from "./uddf";

const ROOT = path.resolve(__dirname, "..");
const AT = "2026-12-13T10:00:00.000Z";

function imported(file: string): DiveRecord[] {
  return parseUddf(fs.readFileSync(path.join(ROOT, file))).map((d) => newRecord(fingerprint(d), d, path.basename(file), "x", AT));
}

describe("exporting the log", () => {
  const dives = [...imported("fixtures/uddf/shearwater-style.uddf"), ...imported("examples/spring-2026.uddf")];
  dives[0].details = { site: 'Koparki, "north"', buddy: "=Ola", tankVolumeL: 12, gas: { o2: 0.32, he: 0 }, leaveOut: true, notes: "line 1\nline 2" };
  const hand = manualDive({ start: "2026-07-02T10:30", maxDepthM: 18, durationMin: 45 }, AT);

  it("writes a table a spreadsheet opens: one row per dive, oldest first", () => {
    const csv = logCsv([...dives, hand]);
    expect(csv.startsWith("﻿number,date,time,site,")).toBe(true);
    const lines = csv.slice(1).trimEnd().split("\r\n");
    expect(lines).toHaveLength(1 + dives.length + 1); // header and the rows: a line break in the notes stays inside its quotes
    expect(csv).toContain('"Koparki, ""north"""');
    expect(csv).toContain("'=Ola"); // not a formula
    expect(csv).toContain("EAN32");
    expect(csv).toContain(",yes,"); // by hand, left out
  });

  it("writes UDDF that reads back as the same dives with the same ids", () => {
    const uddf = logUddf([...dives, hand], AT);
    const back = parseUddf(uddf);
    expect(back).toHaveLength(dives.length + 1);
    for (const d of dives) {
      const again = back.find((b) => fingerprint(b) === d.id);
      expect(again, d.id).toBeDefined();
      expect(again!.samples).toHaveLength(d.dive.samples.length);
      expect(again!.maxDepthM).toBeCloseTo(d.dive.maxDepthM, 1);
    }
    const first = back.find((b) => fingerprint(b) === dives[0].id)!;
    expect(first).toMatchObject({ site: 'Koparki, "north"', notes: "line 1\nline 2\nBuddy: =Ola" });
    expect(first.tanks[0]).toMatchObject({ volumeL: 12 });
    expect(Object.values(first.gasMixes).map((m) => m.o2)).toContain(0.32);
  });

  it("names the files by the day", () => {
    expect(exportName("csv", AT)).toBe("divedeck-log-2026-12-13.csv");
  });
});
