import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { csvDate, csvMinutes, parseCsvLog, readCsvLog } from "./csvLog";
import { fingerprint } from "./dive";
import { diveFileKind, linesLeftOut, parseDiveFile, previewCsv } from "./diveFile";
import { newPositions, subsurfaceSites } from "./subsurface";

const read = (p: string) => new Uint8Array(fs.readFileSync(path.join(__dirname, "..", "fixtures", p)));

describe("other apps' logs", () => {
  it("reads Subsurface's logbook: profile, cylinders, gas switch, sites with GPS", () => {
    const data = read("subsurface/logbook.ssrf");
    expect(diveFileKind(data, "logbook.ssrf")).toBe("subsurface");
    const [a, b] = parseDiveFile(data, "logbook.ssrf");
    expect(a).toMatchObject({ start: "2024-05-01T10:12:00", site: "Blue Hole", location: "Dahab, Egypt", maxDepthM: 28.4, durationS: 2550, minTempC: 24, computer: "Shearwater Perdix AI" });
    expect(a.notes).toBe("Arch at 55 m from above\nBuddy: Ola");
    expect(a.tanks[0]).toMatchObject({ volumeL: 12, startBar: 200, endBar: 60 });
    expect(a.gasMixes.mix1.o2).toBeCloseTo(0.32);
    expect(a.samples.map((s) => s.mixRef)).toEqual(["mix1", null, null, "mix2", null]);
    expect(a.samples[3].decoDepthM).toBe(3);
    expect(b).toMatchObject({ start: "2024-06-02T09:05:00", site: "Koparki", manual: true, maxDepthM: 12.5 });
    expect(subsurfaceSites(data).filter((s) => s.lat !== null)).toEqual([{ name: "Blue Hole", location: "Dahab, Egypt", lat: 28.572081, lng: 34.537123 }]);
    expect(newPositions(data)).toEqual([{ name: "Blue Hole", lat: 28.572081, lng: 34.537123 }]);
    expect(newPositions(data, [{ name: " blue hole" }])).toEqual([]);
    expect(newPositions(new TextEncoder().encode("<uddf/>"))).toEqual([]);
  });

  it("reads a CSV log, skipping rows without a date, depth or time", () => {
    const data = read("csv/paper-logbook.csv");
    expect(diveFileKind(data, "paper-logbook.csv")).toBe("csv");
    const { dives, skipped } = parseCsvLog(new TextDecoder().decode(data));
    expect(skipped).toEqual([{ line: 4, problems: [{ field: "date", value: "" }, { field: "maxDepth", value: "" }, { field: "duration", value: "" }] }]);
    expect(dives[0]).toMatchObject({ start: "2019-07-12T10:30:00", maxDepthM: 18.5, durationS: 2700, site: "Koparki", location: "Jaworzno", minTempC: 18, notes: 'First dive "after" the course\nBuddy: Kowalski, Jan' });
    expect(dives[0].tanks[0]).toMatchObject({ volumeL: 12, startBar: 200, endBar: 70 });
    expect(dives[1]).toMatchObject({ start: "2019-07-13T12:00:00", durationS: 2880, gasMixes: { mix1: { o2: 0.32 } } });
    expect([csvMinutes("45:30"), csvMinutes("1:05:00"), csvMinutes("x")]).toEqual([45.5, 65, null]);
    expect(() => parseCsvLog("Name;Site\nx;y\n")).toThrow();
  });

  it("takes only dates of the calendar and hours of the clock", () => {
    expect(["31.02.2025", "2025-02-29", "13/13/2024", "2024-05-012", "x"].map(csvDate)).toEqual([null, null, null, null, null]);
    expect(["29.02.2024", "2024-5-1", "1/5/2024 10:00"].map(csvDate)).toEqual(["2024-02-29", "2024-05-01", "2024-05-01"]);
    expect(parseCsvLog("date,time,depth,duration\n2024-05-01,25:10,18,45\n2024-05-02,9.05,18,45\n").dives.map((d) => d.start)).toEqual(["2024-05-01T12:00:00", "2024-05-02T09:05:00"]);
  });

  it("previews a CSV log: what is new, known or twice, and each row left out with its line", () => {
    const csv = 'date;depth;duration;notes\n01.05.2024;18;45;"two\nlines"\n\n31.02.2024;18;45;\n02.05.2024;deep;;\n01.05.2024;18;45;again\n03.05.2024;12;30;\n';
    const data = new TextEncoder().encode(csv);
    const { dives, skipped } = previewCsv(data, []);
    expect(dives.map((d) => d.known)).toEqual([false, true, false]);
    expect(skipped).toEqual([
      { line: 5, problems: [{ field: "date", value: "31.02.2024" }] },
      { line: 6, problems: [{ field: "maxDepth", value: "deep" }, { field: "duration", value: "" }] },
    ]);
    expect(previewCsv(data, [fingerprint(dives[2].dive)]).dives.map((d) => d.known)).toEqual([false, true, true]);
    expect(linesLeftOut(data, "log.csv")).toEqual([5, 6]);
    expect(linesLeftOut(read("subsurface/logbook.ssrf"), "logbook.ssrf")).toEqual([]);
    // Nothing but bad rows: said row by row in the preview, an error for an import.
    expect(readCsvLog("date,depth,duration\nx,1,1\n")).toMatchObject({ dives: [], skipped: [{ line: 2 }] });
    expect(() => parseCsvLog("date,depth,duration\nx,1,1\n")).toThrow("No dives in the CSV");
  });
});
