import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SAMPLE_HASHES } from "./samples";
import { sha256Bytes } from "./sha256";

const DIR = path.join(__dirname, "..", "examples");

describe("the sample dives", () => {
  it("are known by their files, whichever line endings Git gave them", () => {
    const hashes = fs
      .readdirSync(DIR)
      .filter((n) => n.endsWith(".uddf"))
      .flatMap((n) => {
        const lf = fs.readFileSync(path.join(DIR, n), "utf8").replace(/\r\n/g, "\n");
        return [lf, lf.replace(/\n/g, "\r\n")].map((text) => sha256Bytes(new TextEncoder().encode(text)));
      });
    expect(new Set(hashes)).toEqual(SAMPLE_HASHES);
  });
});
