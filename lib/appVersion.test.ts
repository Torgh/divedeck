import { afterEach, describe, expect, it, vi } from "vitest";
import { buildVersion } from "../scripts/buildVersion";
import { appVersion, compareVersions } from "./appVersion";
import { buildExport, noExportYet, readExport } from "./exportFile";
import { emptyKit } from "./kit";

afterEach(() => vi.unstubAllEnvs());

describe("the app's version", () => {
  it("is the release's where one is made, else git's", () => {
    expect(buildVersion({ ...process.env, DIVEDECK_VERSION: "1.4.0" })).toBe("1.4.0");
    // CI's clone may have no tags.
    expect(buildVersion({ ...process.env, DIVEDECK_VERSION: "" })).toMatch(/^(|\d+\.\d+\.\d+(-\d+-g[0-9a-f]+)?)$/);
  });

  it("is compared by its numbers, and only when both are known", () => {
    expect(compareVersions("1.3.2", "1.10.0")).toBeLessThan(0);
    expect(compareVersions("2.0.0", "1.9.9-4-gabc1234")).toBeGreaterThan(0);
    expect(compareVersions("1.3.2-5-gfe77298", "1.3.2")).toBe(0);
    // As builds were named before.
    expect(compareVersions("1.3.2+5.fe77298", "1.3.2")).toBe(0);
    expect(compareVersions("", "1.3.2")).toBe(0);
    expect(compareVersions("1.3.2", "1.3.9", 2)).toBe(0);
  });

  it("goes with the phone's file, when known", () => {
    const file = () => buildExport({ dives: [], trips: [], kit: emptyKit(), units: "metric" }, "2026-12-20T10:00:00.000Z");
    vi.stubEnv("NEXT_PUBLIC_APP_VERSION", "1.4.0");
    expect(appVersion()).toBe("1.4.0");
    expect(readExport(JSON.parse(JSON.stringify(file()))).app).toBe("1.4.0");
    expect(noExportYet().app).toBeUndefined();
    vi.stubEnv("NEXT_PUBLIC_APP_VERSION", "");
    expect(file()).not.toHaveProperty("app");
  });
});
