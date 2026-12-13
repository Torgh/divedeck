import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { csvMinutes, parseCsvLog } from "./csvLog";
import { diveFileKind, parseDiveFile } from "./diveFile";
import { subsurfaceSites } from "./subsurface";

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
  });

  it("reads a CSV log, skipping rows without a date, depth or time", () => {
    const data = read("csv/paper-logbook.csv");
    expect(diveFileKind(data, "paper-logbook.csv")).toBe("csv");
    const { dives, skipped } = parseCsvLog(new TextDecoder().decode(data));
    expect(skipped).toBe(1);
    expect(dives[0]).toMatchObject({ start: "2019-07-12T10:30:00", maxDepthM: 18.5, durationS: 2700, site: "Koparki", location: "Jaworzno", minTempC: 18, notes: 'First dive "after" the course\nBuddy: Kowalski, Jan' });
    expect(dives[0].tanks[0]).toMatchObject({ volumeL: 12, startBar: 200, endBar: 70 });
    expect(dives[1]).toMatchObject({ start: "2019-07-13T12:00:00", durationS: 2880, gasMixes: { mix1: { o2: 0.32 } } });
    expect([csvMinutes("45:30"), csvMinutes("1:05:00"), csvMinutes("x")]).toEqual([45.5, 65, null]);
    expect(() => parseCsvLog("Name;Site\nx;y\n")).toThrow();
  });
});
