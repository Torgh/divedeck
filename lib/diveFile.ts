/** Any dive file DiveDeck reads: UDDF, Subsurface's logbook, or a CSV log. */

import { type Dive, fingerprint } from "./dive";
import { type CsvSkipped, looksLikeCsvLog, parseCsvLog, readCsvLog } from "./csvLog";
import { parseSubsurface, subsurfaceRoot } from "./subsurface";
import { decodeXml, parseUddf } from "./uddf";

export type DiveFileKind = "uddf" | "subsurface" | "csv";

/** What a file is, by its content (the name only tells a CSV apart). */
export function diveFileKind(data: Uint8Array, fileName = ""): DiveFileKind {
  const head = decodeXml(data.slice(0, 4096));
  if (/\.csv$/i.test(fileName) || (!head.trimStart().startsWith("<") && looksLikeCsvLog(head))) return "csv";
  if (/<divelog[\s>]/i.test(head) && subsurfaceRoot(data)) return "subsurface";
  return "uddf";
}

/** The dives in a file; throws UddfParseError when it can't be read. */
export function parseDiveFile(data: Uint8Array, fileName = ""): Dive[] {
  const kind = diveFileKind(data, fileName);
  if (kind === "csv") return parseCsvLog(decodeXml(data)).dives;
  if (kind === "subsurface") return parseSubsurface(data);
  return parseUddf(data);
}

/** A CSV log before it is imported: which rows become dives, which are in the log already (or twice in the file), and which are left out. */
export interface CsvPreview {
  dives: { dive: Dive; known: boolean }[];
  skipped: CsvSkipped[];
}

export function previewCsv(data: Uint8Array, known: Iterable<string>): CsvPreview {
  const seen = new Set(known);
  const { dives, skipped } = readCsvLog(decodeXml(data));
  return {
    skipped,
    dives: dives.map((dive) => {
      const id = fingerprint(dive);
      const there = seen.has(id);
      seen.add(id);
      return { dive, known: there };
    }),
  };
}

/** The lines of a CSV log that hold no dive; none for any other file. */
export function linesLeftOut(data: Uint8Array, fileName = ""): number[] {
  return diveFileKind(data, fileName) === "csv" ? readCsvLog(decodeXml(data)).skipped.map((s) => s.line) : [];
}
