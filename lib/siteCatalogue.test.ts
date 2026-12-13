import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { emptyKit } from "./kit";
import { manualDive } from "./manualDive";
import type { DiveRecord } from "./record";
import { siteCatalogue, siteKey } from "./siteCatalogue";
import { DiveStore } from "./server/diveStore";
import { KitStore } from "./server/kitStore";
import { renameSite } from "./server/siteRename";
import { isolateEnv, restoreEnv } from "../test-env";

const AT = "2026-12-13T10:00:00.000Z";
let n = 0;
function dive(site: string | undefined, start: string, maxDepthM = 18, location?: string): DiveRecord {
  return manualDive({ start, maxDepthM, durationMin: 40, ...(site ? { site } : {}), ...(location ? { location } : {}) }, AT, String(++n).padStart(24, "0"));
}

describe("the site catalogue", () => {
  it("makes spellings that differ in case, accents and spaces one site", () => {
    expect(siteKey(" Kopárki  ")).toBe(siteKey("koparki"));
    expect(siteKey("Łódź-Port")).toBe("lodz port");
    expect(siteKey("Koparki")).not.toBe(siteKey("Koparki 2"));
  });

  it("lists one entry per site, the most recent first, with its dives", () => {
    const kit = { ...emptyKit(), sites: [{ name: "KOPARKI", water: "fresh" as const }] };
    const sites = siteCatalogue(
      [
        dive("Koparki", "2026-05-01T10:00", 20, "Jaworzno"),
        dive("koparki ", "2026-06-01T10:00", 25),
        dive("Koparki", "2026-07-01T10:00", 18),
        dive("Hańcza", "2026-04-01T10:00", 40),
        dive(undefined, "2026-08-01T10:00"),
        dive("!!", "2026-08-02T10:00"),
      ],
      kit,
    );
    expect(sites.map((s) => s.name)).toEqual(["Koparki", "Hańcza"]);
    expect(sites[0]).toMatchObject({ spellings: ["Koparki", "koparki"], location: "Jaworzno", water: "fresh", deepestM: 25, lastStart: "2026-07-01T10:00:00" });
    expect(sites[0].dives.map((d) => d.seq)).toEqual([2, 3, 4]);
    expect(sites[0].mapUrl).toContain("Koparki%2C%20Jaworzno");
    expect(sites[1]).toMatchObject({ location: null, water: null });
  });
});

describe("renaming and merging sites", () => {
  let home: string;
  const saved = { ...process.env };
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "adm-sites-"));
    isolateEnv(home);
  });
  afterEach(() => {
    restoreEnv(saved);
    fs.rmSync(home, { recursive: true, force: true });
  });

  it("renames every dive at the old names, keeps a version, and moves the water", async () => {
    const store = new DiveStore();
    const kits = new KitStore();
    const [a, b, c, d] = [dive("Koparki", "2026-05-01T10:00"), dive("koparki", "2026-06-01T10:00"), dive("Kamieniołom Koparki", "2026-07-01T10:00"), dive("Hańcza", "2026-04-01T10:00")];
    for (const r of [a, b, c, d]) await store.addManual(r);
    await kits.update({ sites: [{ name: "Kamieniołom Koparki", water: "fresh" }] });

    expect(await renameSite(["Kamieniołom Koparki", "koparki"], "Koparki", "Jaworzno", store, kits)).toBe(3);
    const sites = siteCatalogue(await store.list(), await kits.get());
    expect(sites.find((s) => s.name === "Koparki")).toMatchObject({ spellings: ["Koparki"], location: "Jaworzno", water: "fresh" });
    expect(sites.find((s) => s.name === "Koparki")?.dives).toHaveLength(3);
    expect((await store.versions(c.id))[0].details.site).toBe("Kamieniołom Koparki");
    expect((await store.get(d.id))?.details.site).toBe("Hańcza");

    // Nothing to change: nothing written.
    expect(await renameSite(["Koparki"], "Koparki", undefined, store, kits)).toBe(0);
    await expect(renameSite(["Koparki"], " ", undefined, store, kits)).rejects.toThrow();
  });
});
