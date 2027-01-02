import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildExport, type DiveDeckExport } from "@/lib/exportFile";
import { emptyKit } from "@/lib/kit";
import { phoneFile } from "@/lib/phoneDives";
import { tempHomePerTest } from "../../app/api/apiTestKit";
import { FakeFilesystem } from "./phoneTestKit";

/**
 * The log on the phone from the first import to the PC's confirmation, through the app's own storage
 * and the web app's own API handlers, as vite.config.mts puts them together.
 */

const phone = vi.hoisted(() => ({ native: false, filesystem: {} as object }));
vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => phone.native, getPlatform: () => (phone.native ? "android" : "web"), convertFileSrc: (uri: string) => uri.replace("file://", "https://localhost") },
}));
vi.mock("@capacitor/filesystem", () => ({
  Directory: { Data: "DATA", Cache: "CACHE" },
  Encoding: { UTF8: "utf8" },
  get Filesystem() {
    return phone.filesystem;
  },
}));

const example = (name: string) => new Uint8Array(fs.readFileSync(path.resolve(__dirname, "../../examples", name)));
const at = (n: number) => new Date(Date.UTC(2026, 11, 1, 10, n)).toISOString();
const SPRING = phoneFile("spring.uddf", example("spring-2026.uddf"), at(0));
const SUMMER = phoneFile("summer.uddf", example("summer-2026.uddf"), at(1));

// Nothing here should reach a PC's folders; if something did, it would find an empty one.
const home = tempHomePerTest();
let disk: FakeFilesystem;

/** The app started anew, on what is stored on the phone. */
async function start() {
  vi.resetModules();
  // Here, not once for the file: a mock outlives resetModules() and would keep the first test's log.
  vi.doMock("@/lib/server/backends", () => import("./server/backends"));
  vi.doMock("@/lib/server/files", () => import("./server/files"));
  vi.doMock("next/server", () => import("./server/next"));
  const [log, { answer }] = await Promise.all([import("./log"), import("./server/routes")]);
  await log.loadPhoneLog();
  const ask = async (url: string, method = "GET", body?: unknown) => {
    const res = await answer(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    return [res.status, await res.json()] as const;
  };
  const buddy = (id: string) => log.currentLog()!.content.dives.find((d) => d.id === id)?.details.buddy;
  return { ...log, ask, buddy };
}
const exported = (now: string, over: Partial<DiveDeckExport> = {}) => ({ ...buildExport({ dives: SPRING.records, trips: [], kit: emptyKit(), units: "metric" }, now), ...over });

beforeEach(() => {
  phone.native = false;
  disk = new FakeFilesystem();
  phone.filesystem = disk.api;
});

describe("the log on the phone", () => {
  it("is empty at first, and starts without a PC", async () => {
    const app = await start();
    expect(app.currentLog()).toBeNull();
    expect(() => app.phoneBackend()).toThrow("No log");
    await app.startAlone();
    expect(app.currentLog()).toMatchObject({ content: { dives: [] }, changes: 0, unsent: false });
    expect((await start()).currentLog()).not.toBeNull();
  });

  it("keeps imported dives and changes over a restart", async () => {
    let app = await start();
    await app.startAlone();
    await app.addPhoneFile(SPRING.file);
    const { id } = SPRING.records[0];
    expect((await app.ask(`/api/dives/${id}`, "PATCH", { buddy: "Żaneta" }))[0]).toBe(200);
    expect(app.buddy(id)).toBe("Żaneta");
    expect(fs.readdirSync(home())).toEqual([]);

    app = await start();
    expect(app.buddy(id)).toBe("Żaneta");
    expect(app.currentLog()).toMatchObject({ changes: 1, unsent: true, revision: 0 });
    expect(app.currentLog()!.phoneOnly.size).toBe(SPRING.records.length);
  });

  it("tells the screens of each change", async () => {
    const app = await start();
    const told = vi.fn();
    const stop = app.subscribeLog(told);
    await app.startAlone();
    expect(told).toHaveBeenCalled();
    told.mockClear();
    stop();
    await app.addPhoneFile(SPRING.file);
    expect(told).not.toHaveBeenCalled();
  });

  it("stops waiting for the PC once its export holds what was sent, and only that", async () => {
    let app = await start();
    await app.takeExport(exported(at(2)));
    const [first, second] = SPRING.records;
    await app.ask(`/api/dives/${first.id}`, "PATCH", { buddy: "Ana" });
    const sent = JSON.parse(await app.packLog(at(3)));
    expect(sent.changes).toHaveLength(1);
    expect(app.currentLog()).toMatchObject({ changes: 1, unsent: false });
    await app.ask(`/api/dives/${second.id}`, "PATCH", { buddy: "Bo" });

    // The PC's log with Ana in it, written before it heard of Bo.
    const dives = SPRING.records.map((d) => (d.id === first.id ? { ...d, details: { ...d.details, buddy: "Ana" } } : d));
    await app.takeExport(exported(at(4), { dives, fromPhoneAt: at(3) }));
    expect([app.buddy(first.id), app.buddy(second.id)]).toEqual(["Ana", "Bo"]);
    expect(app.currentLog()).toMatchObject({ changes: 1, unsent: true });
    app = await start();
    expect([app.buddy(first.id), app.buddy(second.id)]).toEqual(["Ana", "Bo"]);
  });

  it("keeps a change that never reached the PC when a newer export comes", async () => {
    const app = await start();
    await app.takeExport(exported(at(2)));
    const { id } = SPRING.records[0];
    await app.ask(`/api/dives/${id}`, "PATCH", { buddy: "Ana" });
    await app.packLog(at(3));
    await app.sendingFailed();
    expect(app.currentLog()!.unsent).toBe(true);
    await app.takeExport(exported(at(4)));
    expect(app.buddy(id)).toBe("Ana");
    expect(app.currentLog()).toMatchObject({ changes: 1, unsent: true });
  });

  it("sends a change taken back after it was sent, so the PC takes it back too", async () => {
    const app = await start();
    const [first, ...rest] = SPRING.records;
    await app.takeExport(exported(at(2), { dives: [{ ...first, details: { ...first.details, buddy: "Ola" } }, ...rest] }));
    await app.ask(`/api/dives/${first.id}`, "PATCH", { buddy: "Ana" });
    await app.packLog(at(3));
    await app.ask(`/api/dives/${first.id}`, "PATCH", { buddy: "Ola" });
    expect(app.currentLog()).toMatchObject({ changes: 1, unsent: true });
    expect(JSON.parse(await app.packLog(at(4))).changes).toHaveLength(1);
  });

  it("takes imported dives out again", async () => {
    const app = await start();
    await app.startAlone();
    await app.addPhoneFile(SPRING.file);
    await app.addPhoneFile(SUMMER.file);
    await app.removePhoneFiles((f) => f.fileName === "spring.uddf");
    expect(app.currentLog()!.content.dives).toHaveLength(SUMMER.records.length);
    expect((await start()).currentLog()!.content.dives).toHaveLength(SUMMER.records.length);
  });

  it("shows the sample dives, and knows them from the diver's own", async () => {
    const app = await start();
    const { loadSamples, samplesHere } = await import("./samples");
    expect(await loadSamples()).toBe(SPRING.records.length + SUMMER.records.length);
    expect(samplesHere(app.currentLog()!)).toBe(SPRING.records.length + SUMMER.records.length);
    expect(app.currentLog()!.content.dives.map((d) => d.id)).toContain(SPRING.records[0].id);
  });

  it("removes everything it kept", async () => {
    const app = await start();
    await app.startAlone();
    await app.addPhoneFile(SPRING.file);
    await app.forgetPhoneLog();
    expect(app.currentLog()).toBeNull();
    expect([...disk.files.keys()]).toEqual([]);
  });
});

describe("a copy of the whole log", () => {
  it("brings the log, its changes and its bin back on a new phone", async () => {
    const old = await start();
    await old.takeExport(exported(at(2)));
    await old.addPhoneFile(SUMMER.file);
    const [kept, deleted] = SPRING.records;
    await old.ask(`/api/dives/${kept.id}`, "PATCH", { buddy: "Ana" });
    expect((await old.ask(`/api/dives/${deleted.id}`, "DELETE"))[0]).toBe(200);
    const copy = JSON.parse(await old.packLog(at(3), true));

    disk.files.clear();
    let fresh = await start();
    expect(fresh.currentLog()).toBeNull();
    await fresh.takeCopy(copy);
    fresh = await start();
    const ids = fresh.currentLog()!.content.dives.map((d) => d.id);
    expect(ids).toHaveLength(SPRING.records.length + SUMMER.records.length - 1);
    expect(ids).not.toContain(deleted.id);
    expect(fresh.buddy(kept.id)).toBe("Ana");
    expect(JSON.stringify((await fresh.ask("/api/dives/bin"))[1])).toContain(deleted.id);
  });

  it("is added to the log already here", async () => {
    const other = await start();
    await other.startAlone();
    await other.addPhoneFile(SUMMER.file);
    const copy = JSON.parse(await other.packLog(at(3), true));

    disk.files.clear();
    const here = await start();
    await here.startAlone();
    await here.addPhoneFile(SPRING.file);
    await here.takeCopy(copy);
    expect(here.currentLog()!.content.dives).toHaveLength(SPRING.records.length + SUMMER.records.length);
    expect(here.currentLog()!.unsent).toBe(true);
  });
});

describe("a stored file that can't be read", () => {
  const [LOG, FILES, STATE] = ["DATA/log.divedeck.json", "DATA/phone-dives.json", "DATA/phone-changes.json"];
  const [first, second] = SPRING.records;

  it("is never taken for an empty phone, and nothing is written over it", async () => {
    const app = await start();
    await app.startAlone();
    await app.addPhoneFile(SPRING.file);
    for (const name of [LOG, FILES, STATE]) {
      const good = disk.files.get(name)!;
      disk.files.set(name, good.slice(0, good.length / 2));
      const before = new Map(disk.files);
      const broken = await start();
      expect(broken.currentLog()).toBeUndefined();
      expect(broken.currentDamage()?.files).toEqual([name.replace("DATA/", "")]);
      expect(disk.files).toEqual(before);
      disk.files.set(name, good);
    }
    expect((await start()).currentLog()!.content.dives).toHaveLength(SPRING.records.length);
  });

  it("is set aside when the diver goes on, and the rest opens", async () => {
    const app = await start();
    await app.startAlone();
    await app.addPhoneFile(SPRING.file);
    disk.files.set(LOG, "{");
    let after = await start();
    await after.recoverLog();
    expect(after.currentDamage()).toBeNull();
    expect(after.currentLog()!.content.dives).toHaveLength(SPRING.records.length);
    expect(disk.files.get("DATA/damaged-log.divedeck.json")).toBe("{");
    after = await start();
    expect(after.currentLog()!.content.dives).toHaveLength(SPRING.records.length);
    await after.forgetPhoneLog();
    expect([...disk.files.keys()]).toEqual([]);
  });

  it("gets the PC's log back from its export, with the changes made here", async () => {
    const app = await start();
    await app.takeExport(exported(at(2)));
    await app.ask(`/api/dives/${first.id}`, "PATCH", { buddy: "Ana" });
    disk.files.set(LOG, "");
    let after = await start();
    await expect(after.recoverLog({ format: "other" })).rejects.toThrow();
    expect(after.currentDamage()).not.toBeNull();
    await after.recoverLog(exported(at(3)));
    after = await start();
    expect(after.buddy(first.id)).toBe("Ana");
    expect(after.currentLog()).toMatchObject({ changes: 1, unsent: true });
  });

  it("gets everything back from a backup", async () => {
    const app = await start();
    await app.takeExport(exported(at(2)));
    await app.ask(`/api/dives/${first.id}`, "PATCH", { buddy: "Ana" });
    const backup = JSON.parse(await app.backupLog(at(3)));
    await app.ask(`/api/dives/${second.id}`, "PATCH", { buddy: "Bo" });
    disk.files.set(LOG, "oops");
    let after = await start();
    await after.recoverLog(backup);
    after = await start();
    expect([after.buddy(first.id), after.buddy(second.id)]).toEqual(["Ana", "Bo"]);
  });
});

describe("a backup", () => {
  it("leaves what waits for the PC waiting", async () => {
    const app = await start();
    await app.startAlone();
    expect(app.currentLog()!.lastChange).toBe("");
    await app.addPhoneFile(SUMMER.file);
    await app.backupLog(at(3));
    expect(app.currentLog()!.unsent).toBe(true);
  });

  it("is asked for when something came since the last one, two weeks on", async () => {
    const { backupDue } = await import("@/lib/phoneDives");
    const now = new Date("2026-12-20T10:00:00Z");
    expect(backupDue("", null, now)).toBe(false);
    expect(backupDue("2026-12-19T10:00:00Z", null, now)).toBe(true);
    expect(backupDue("2026-12-19T10:00:00Z", "2026-12-15T10:00:00Z", now)).toBe(false);
    expect(backupDue("2026-12-19T10:00:00Z", "2026-12-01T10:00:00Z", now)).toBe(true);
    expect(backupDue("2026-11-30T10:00:00Z", "2026-12-01T10:00:00Z", now)).toBe(false);
  });
});

describe("the files on the phone", () => {
  const LOG = "DATA/log.divedeck.json";

  it("keeps the old log when the phone is full, and says that saving failed", async () => {
    const app = await start();
    await app.takeExport(exported(at(2)));
    const before = disk.files.get(LOG);
    disk.full = true;
    await expect(app.takeExport(exported(at(4), { dives: [] }))).rejects.toThrow("No space");
    expect(disk.files.get(LOG)).toBe(before);
    disk.full = false;
    expect((await start()).currentLog()!.content.dives).toHaveLength(SPRING.records.length);
  });

  it("reads the new file when the app was closed just before it took the old one's place", async () => {
    await (await start()).takeExport(exported(at(2)));
    disk.files.set(`${LOG}.new`, disk.files.get(LOG)!);
    disk.files.delete(LOG);
    expect((await start()).currentLog()!.content.dives).toHaveLength(SPRING.records.length);
  });

  it("writes a text in pieces and reads it on Android as a web resource", async () => {
    const { readJson, writeText } = await import("./files");
    const append = vi.spyOn(disk.api, "appendFile");
    const text = "🤿".repeat(600_001);
    await writeText("large.json", JSON.stringify(text));
    expect(append).toHaveBeenCalled();
    phone.native = true;
    vi.stubGlobal("fetch", async (url: string) => new Response(disk.files.get(url.replace("https://localhost/", ""))));
    try {
      expect((await readJson("large.json")) === text).toBe(true);
      expect(await readJson("missing.json")).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("the pages' requests, answered on the phone", () => {
  it("finds the page asked for: fixed paths before ids", async () => {
    const app = await start();
    await app.takeExport(exported(at(2)));
    const { id } = SPRING.records[0];
    expect((await app.ask("/api/dives"))[0]).toBe(200);
    expect((await app.ask(`/api/dives/${encodeURIComponent(id)}`))[0]).toBe(200);
    expect((await app.ask("/api/dives/bin"))[0]).toBe(200);
    expect((await app.ask("/api/dives/no-such-dive"))[0]).toBe(404);
  });

  it("says which requests only a PC answers", async () => {
    const app = await start();
    await app.startAlone();
    expect(await app.ask("/api/storage")).toEqual([404, { error: "Not on the phone: GET /api/storage" }]);
    expect((await app.ask("/api/year", "DELETE"))[0]).toBe(404);
  });

  it("answers every API route but those only a PC has", () => {
    // A new route has to be put in server/routes.ts too, or here with a reason.
    // trips/[id]/plan: TripDeck on the same computer sends to it.
    const ONLY_PC = /^(auth|coach|events|export|import|migrate|phone|settings|storage|version|trips\/\[id\]\/plan)(\/|$)/;
    const dir = path.resolve(__dirname, "../../app/api");
    const routes = fs
      .readdirSync(dir, { recursive: true, encoding: "utf8" })
      .filter((f) => path.basename(f) === "route.ts")
      .map((f) => path.dirname(f).split(path.sep).join("/"));
    const wired = fs.readFileSync(path.resolve(__dirname, "server/routes.ts"), "utf8");
    expect(routes.length).toBeGreaterThan(20);
    expect(routes.filter((r) => !ONLY_PC.test(r) && !wired.includes(`"@/app/api/${r}/route"`))).toEqual([]);
  });
});

describe("a save while another runs", () => {
  it("waits for its turn, also after one that failed", async () => {
    const { withLock } = await import("./server/files");
    const order: string[] = [];
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const first = withLock("a", async () => {
      await gate;
      order.push("first");
      throw new Error("no");
    });
    const second = withLock("a", async () => void order.push("second"));
    await withLock("b", async () => void order.push("another name"));
    release();
    await expect(first).rejects.toThrow("no");
    await second;
    expect(order).toEqual(["another name", "first", "second"]);
  });
});
