/** Any dive file DiveDeck reads: UDDF, Subsurface's logbook, or a CSV log. */

import type { Dive } from "./dive";
import { looksLikeCsvLog, parseCsvLog } from "./csvLog";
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
