import { applyClockShift, shiftStart } from "../clockCheck";
import fs from "node:fs";
import fsAsync from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fingerprint } from "../dive";
import { analyzeRecord } from "../record";
import { PARSER_VERSION, parseUddf, UddfParseError } from "../uddf";
import { DiveNotFoundError, DiveStore, settleUpgrades } from "./diveStore";
import { LockTimeoutError, STALE_MS, withLock } from "./files";
import { migrateFromPython } from "./migrate";
import { dataDir, divesDir, pythonDbPath } from "./paths";
import { isolateEnv, restoreEnv } from "../../test-env";

const ROOT = path.resolve(__dirname, "..", "..");
const read = (...p: string[]) => new Uint8Array(fs.readFileSync(path.join(ROOT, ...p)));
const SPRING = read("examples", "spring-2026.uddf");
const SHEARWATER = read("fixtures", "uddf", "shearwater-style.uddf");

let home: string;
let store: DiveStore;
const saved = { ...process.env };

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "adm-store-"));
  isolateEnv(home);
  delete process.env.DIVEDECK_DB;
  store = new DiveStore();
});

afterEach(() => {
  restoreEnv(saved);
  fs.rmSync(home, { recursive: true, force: true });
});

describe("DiveStore", () => {
  it("imports a file once, keeping the original and one file per dive", async () => {
    const first = await store.importFile("spring-2026.uddf", SPRING);
    expect(first.added).toHaveLength(5);
    const again = await store.importFile("spring-2026.uddf", SPRING);
    expect(again).toEqual({ fileName: "spring-2026.uddf", added: [], duplicates: first.added });

    const files = fs.readdirSync(divesDir());
    expect(files).toHaveLength(5);
    expect(files[0]).toMatch(/^2026-03-14 1005 Koparki \([0-9a-f]{24}\)\.dive\.json$/);
    expect(fs.readdirSync(path.join(home, "originals"))).toHaveLength(1);

    const dives = await store.list();
    expect(dives.map((d) => d.dive.start)).toEqual([...dives.map((d) => d.dive.start)].sort());
    expect(await store.get(first.added[0])).toMatchObject({ id: first.added[0], review: null, details: {} });
  });

  it("doesn't keep a copy of a file that brings no new dive", async () => {
    await store.importFile("spring.uddf", SPRING);
    const reexport = new TextEncoder().encode(new TextDecoder().decode(SPRING).replace("<uddf ", "<uddf data-export=\"2\" "));
    expect((await store.importFile("spring-again.uddf", reexport)).added).toEqual([]);
    expect(fs.readdirSync(path.join(home, "originals"))).toHaveLength(1);
  });

  it("refuses files that aren't UDDF, writing nothing", async () => {
    await expect(store.importFile("x.uddf", new TextEncoder().encode("<html/>"))).rejects.toThrow(UddfParseError);
    expect(fs.existsSync(divesDir())).toBe(false);
  });

  it("fills in details, renames the file when the site changes, and removes details again", async () => {
    const [id] = (await store.importFile("sw.uddf", SHEARWATER)).added;
    expect(analyzeRecord((await store.get(id))!).metrics.rmvLMin).toBeNull();

    const updated = await store.updateDetails(id, { site: " Zakrzówek ", tankVolumeL: 12, buddy: "Ola" });
    expect(updated.details).toEqual({ site: "Zakrzówek", tankVolumeL: 12, buddy: "Ola" });
    expect(analyzeRecord(updated).metrics.rmvLMin).toBeGreaterThan(0);
    expect(fs.readdirSync(divesDir())).toEqual([`2026-09-12 1015 Zakrzówek (${id}).dive.json`]);

    const cleared = await store.updateDetails(id, { site: "", buddy: null, tankVolumeL: undefined });
    expect(cleared.details).toEqual({ tankVolumeL: 12 });
    expect(fs.readdirSync(divesDir())).toEqual([`2026-09-12 1015 (${id}).dive.json`]);
  });

  it("saves reviews and reports unknown dives", async () => {
    const [id] = (await store.importFile("sw.uddf", SHEARWATER)).added;
    const record = await store.saveReview(id, "## Review");
    expect(record.review?.markdown).toBe("## Review");
    expect((await store.get(id))?.review?.markdown).toBe("## Review");
    await expect(store.saveReview("nope", "x")).rejects.toThrow(DiveNotFoundError);
    expect(await store.get("nope")).toBeUndefined();
  });

  it("keeps a clock correction when the dive is parsed again", async () => {
    const [id] = (await store.importFile("sw.uddf", SHEARWATER)).added;
    const before = (await store.get(id))!.dive.start!;
    await store.update(id, (r) => applyClockShift(r, -60));
    const file = path.join(divesDir(), fs.readdirSync(divesDir())[0]);
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, "utf8")), parserVersion: 1 }));
    const [record] = await store.list();
    expect(record.parserVersion).toBe(PARSER_VERSION);
    expect(record.dive.start).toBe(shiftStart(before, -60));
    await settleUpgrades();
  });

  it("parses dives again when a newer parser is installed, keeping details and the review", async () => {
    const [id] = (await store.importFile("sw.uddf", SHEARWATER)).added;
    await store.updateDetails(id, { site: "Koparki" });
    await store.saveReview(id, "kept");
    const file = path.join(divesDir(), fs.readdirSync(divesDir())[0]);
    const old = JSON.parse(fs.readFileSync(file, "utf8"));
    fs.writeFileSync(file, JSON.stringify({ ...old, parserVersion: 1, dive: { ...old.dive, samples: [] } }));

    const [record] = await store.list();
    expect(record.parserVersion).toBe(PARSER_VERSION);
    expect(record.dive.samples.length).toBeGreaterThan(0);
    expect(record.details.site).toBe("Koparki");
    expect(record.review?.markdown).toBe("kept");

    // The read wrote nothing; the upgraded dive is saved afterwards, in the background.
    expect(JSON.parse(fs.readFileSync(file, "utf8")).parserVersion).toBe(1);
    await settleUpgrades();
    const saved = JSON.parse(fs.readFileSync(path.join(divesDir(), fs.readdirSync(divesDir())[0]), "utf8"));
    expect(saved).toMatchObject({ parserVersion: PARSER_VERSION, details: { site: "Koparki" }, review: { markdown: "kept" } });
    expect(saved.dive.samples.length).toBeGreaterThan(0);
  });

  it("saves the dives upgraded by a new parser one at a time", async () => {
    const ids = (await store.importFile("spring.uddf", SPRING)).added;
    for (const name of fs.readdirSync(divesDir())) {
      const file = path.join(divesDir(), name);
      fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, "utf8")), parserVersion: 1 }));
    }
    const backend = store.backend;
    let writing = 0;
    let most = 0;
    const write = backend.write.bind(backend);
    backend.write = async (...args) => {
      most = Math.max(most, ++writing);
      try {
        return await write(...args);
      } finally {
        writing--;
      }
    };
    await Promise.all([store.list(), store.list(), store.get(ids[0])]);
    await settleUpgrades();
    expect(most).toBe(1);
    expect(fs.readdirSync(divesDir()).map((n) => JSON.parse(fs.readFileSync(path.join(divesDir(), n), "utf8")).parserVersion)).toEqual(
      ids.map(() => PARSER_VERSION),
    );
  });

  it("hands out copies: changing a listed dive doesn't change the log", async () => {
    const [id] = (await store.importFile("sw.uddf", SHEARWATER)).added;
    const [listed] = await store.list();
    listed.details.site = "changed in memory";
    (await store.get(id))!.details.buddy = "nobody";
    expect((await store.get(id))!.details).toEqual({});
  });

  it("keeps an outdated dive as it is when its original file is gone", async () => {
    const [id] = (await store.importFile("sw.uddf", SHEARWATER)).added;
    const file = path.join(divesDir(), fs.readdirSync(divesDir())[0]);
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, "utf8")), parserVersion: 1 }));
    fs.rmSync(path.join(home, "originals"), { recursive: true });
    expect((await store.get(id))?.parserVersion).toBe(1);
  });

  it("keeps a deleted dive in the bin for 30 days, then removes it and its original for good", async () => {
    const ids = (await store.importFile("spring.uddf", SPRING)).added;
    await store.updateDetails(ids[0], { buddy: "Ola" });
    await store.remove(ids[0]);
    await store.remove(ids[1]);
    expect((await store.list()).map((r) => r.id)).not.toContain(ids[0]);
    expect((await store.bin()).map((b) => b.record.id).sort()).toEqual([ids[0], ids[1]].sort());

    // Imported again: back with what was filled in.
    expect((await store.importFile("spring.uddf", SPRING)).added).toEqual([ids[0], ids[1]]);
    expect((await store.get(ids[0]))?.details).toEqual({ buddy: "Ola" });
    expect(await store.bin()).toEqual([]);

    // The phone's file doesn't bring a deleted dive back.
    await store.remove(ids[0]);
    expect((await store.importFile("spring.uddf", SPRING, { keepDeleted: true })).added).toEqual([]);
    expect(await store.get(ids[0])).toBeUndefined();

    // Past 30 days it goes for good; the original stays while other dives need it.
    const file = path.join(home, "bin", `${ids[0]}.dive.json`);
    const entry = JSON.parse(fs.readFileSync(file, "utf8"));
    fs.writeFileSync(file, JSON.stringify({ ...entry, deletedAt: new Date(Date.now() - 31 * 86_400_000).toISOString() }));
    expect(await store.bin()).toEqual([]);
    expect(fs.readdirSync(path.join(home, "originals"))).toHaveLength(1);
    for (const id of ids.slice(1)) await store.remove(id);
    for (const id of ids.slice(1)) await store.purge(id);
    expect(fs.readdirSync(path.join(home, "originals"))).toEqual([]);
  });

  it("restores a deleted dive without replacing one imported again meanwhile, and skips broken bin files", async () => {
    const [id] = (await store.importFile("sw.uddf", SHEARWATER)).added;
    await store.remove(id);
    const binned = fs.readFileSync(path.join(home, "bin", `${id}.dive.json`), "utf8");
    await store.importFile("sw.uddf", SHEARWATER);
    fs.writeFileSync(path.join(home, "bin", `${id}.dive.json`), binned);
    await store.updateDetails(id, { site: "newer" });
    await store.restore(id);
    expect((await store.get(id))?.details.site).toBe("newer");
    fs.writeFileSync(path.join(home, "bin", "broken.dive.json"), "{ nope");
    fs.writeFileSync(path.join(home, "bin", "notes.txt"), "x");
    expect(await store.bin()).toEqual([]);
    await expect(store.remove("nope")).rejects.toThrow(DiveNotFoundError);
  });

  it("keeps the last 5 versions of what was filled in, and brings one back", async () => {
    const [id] = (await store.importFile("sw.uddf", SHEARWATER)).added;
    await store.updateDetails(id, { site: "first" });
    await store.updateDetails(id, { site: "first" }); // no change: no version
    expect(await store.versions(id)).toHaveLength(1);
    await store.saveReview(id, "debrief 1");
    for (const site of ["b", "c", "d", "e", "f"]) await store.updateDetails(id, { site });
    const versions = await store.versions(id);
    expect(versions).toHaveLength(5);
    expect(versions[0].details.site).toBe("e"); // newest first
    // The oldest two (nothing filled in; "first" before its debrief) went.
    expect(versions.map((v) => v.details.site)).toEqual(["e", "d", "c", "b", "first"]);
    expect(versions[4].review?.markdown).toBe("debrief 1");

    await store.restoreVersion(id, versions[2].replacedAt);
    expect((await store.get(id))?.details.site).toBe("c");
    expect((await store.versions(id))[0].details.site).toBe("f"); // the replaced one is kept too
    await expect(store.restoreVersion(id, "nope")).rejects.toThrow(DiveNotFoundError);

    fs.writeFileSync(path.join(home, "history", `${id}.broken.json`), "{");
    expect(await store.versions(id)).toHaveLength(5);
    await store.remove(id);
    await store.purge(id);
    expect(fs.readdirSync(path.join(home, "history"))).toEqual([]);
  });

  it("keeps every version when several saves share a millisecond", async () => {
    const [id] = (await store.importFile("sw.uddf", SHEARWATER)).added;
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse("2099-01-01T00:00:00Z"));
    try {
      for (const site of ["a", "b", "c", "d"]) await store.updateDetails(id, { site });
      expect((await store.versions(id)).map((v) => v.details.site)).toEqual(["c", "b", "a", undefined]);
    } finally {
      clock.mockRestore();
    }
  });

  it("keeps a dive whose site changes only in case (one file on Windows and macOS)", async () => {
    const [id] = (await store.importFile("sw.uddf", SHEARWATER)).added;
    await store.updateDetails(id, { site: "koparki" });
    await store.updateDetails(id, { site: "Koparki" });
    expect((await store.get(id))?.details.site).toBe("Koparki");
    expect(fs.readdirSync(path.join(home, "dives")).filter((f) => f.includes(id))).toHaveLength(1);
  });

  it("ignores files that aren't dive records", async () => {
    fs.mkdirSync(divesDir(), { recursive: true });
    fs.writeFileSync(path.join(divesDir(), "notes (abc).dive.json"), "{ not json");
    fs.writeFileSync(path.join(divesDir(), "other (def).dive.json"), JSON.stringify({ format: "something-else" }));
    expect(await store.list()).toEqual([]);
    expect(await store.get("def")).toBeUndefined();
  });
});

describe("withLock", () => {
  /** Counts the tries to take a lock, so a test can hold it until the others have really come up against it. */
  function countTries(name: string) {
    const write = vi.spyOn(fsAsync, "writeFile");
    const tries = () => write.mock.calls.filter(([file]) => String(file).endsWith(`${name}.lock`)).length;
    return { more: (n: number, since = tries()) => vi.waitFor(() => expect(tries()).toBeGreaterThanOrEqual(since + n), { timeout: 10_000 }) };
  }
  afterEach(() => vi.restoreAllMocks());

  it("runs one holder at a time and recovers a lock left by a crashed process", async () => {
    const order: string[] = [];
    const tries = countTries("x");
    let b: Promise<void> | undefined;
    await withLock("x", async () => {
      order.push("a-start");
      b = withLock("x", async () => void order.push("b"));
      await tries.more(2);
      order.push("a-end");
    });
    await b;
    expect(order).toEqual(["a-start", "a-end", "b"]);

    const stale = path.join(home, "locks", "y.lock");
    fs.writeFileSync(stale, "12345");
    const old = new Date(Date.now() - 60_000);
    fs.utimesSync(stale, old, old);
    expect(await withLock("y", async () => "ran")).toBe("ran");
    expect(fs.existsSync(stale)).toBe(false);
  });

  it("waits out Windows' no access to a lock just being removed, but not a real lack of access", async () => {
    const denied = Object.assign(new Error("EPERM: operation not permitted"), { code: "EPERM" });
    const write = vi.spyOn(fsAsync, "writeFile").mockRejectedValueOnce(denied).mockRejectedValueOnce(denied);
    expect(await withLock("w", async () => "ran")).toBe("ran");
    expect(write).toHaveBeenCalledTimes(3);
    write.mockRejectedValue(denied);
    await expect(withLock("w", async () => "ran")).rejects.toBe(denied);
    write.mockRestore();
  });

  it("lets two waiters take over a stale lock one at a time", async () => {
    fs.mkdirSync(path.join(home, "locks"), { recursive: true });
    const stale = path.join(home, "locks", "s.lock");
    fs.writeFileSync(stale, "crashed");
    const old = new Date(Date.now() - STALE_MS - 30_000);
    fs.utimesSync(stale, old, old);
    const tries = countTries("s");
    let waiting = 3;
    let inside = 0;
    let most = 0;
    const hold = () =>
      withLock("s", async () => {
        most = Math.max(most, ++inside);
        if (--waiting) await tries.more(2);
        inside--;
      });
    await Promise.all([hold(), hold(), hold()]);
    expect(most).toBe(1);
    expect(fs.readdirSync(path.join(home, "locks"))).toEqual([]);
  });

  it("keeps its lock fresh during a long save, and leaves a lock that isn't its own", async () => {
    const file = path.join(home, "locks", "t.lock");
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      await withLock("t", async () => {
        const old = new Date(Date.now() - STALE_MS - 30_000);
        fs.utimesSync(file, old, old);
        vi.advanceTimersByTime(6_000);
        await vi.waitFor(() => expect(Date.now() - fs.statSync(file).mtimeMs).toBeLessThan(STALE_MS));
        fs.writeFileSync(file, "someone else"); // as if another process had taken it over
      });
    } finally {
      vi.useRealTimers();
    }
    expect(fs.readFileSync(file, "utf8")).toBe("someone else");
  });

  it("gives up when another process holds the lock too long", async () => {
    fs.mkdirSync(path.join(home, "locks"), { recursive: true });
    fs.writeFileSync(path.join(home, "locks", "z.lock"), "busy");
    const realNow = Date.now;
    let shift = 0;
    Date.now = () => realNow() + (shift += 5_000);
    try {
      await expect(withLock("z", async () => "never")).rejects.toThrow(LockTimeoutError);
    } finally {
      Date.now = realNow;
    }
  });
});

describe("paths", () => {
  it("uses DIVEDECK_HOME, else the Python database's folder, else ~/.divedeck", () => {
    expect(dataDir()).toBe(home);
    delete process.env.DIVEDECK_HOME;
    process.env.DIVEDECK_DB = path.join(home, "py", "dives.db");
    expect(dataDir()).toBe(path.join(home, "py"));
    expect(pythonDbPath()).toBe(path.join(home, "py", "dives.db"));
    delete process.env.DIVEDECK_DB;
    process.env.HOME = process.env.USERPROFILE = home;
    expect(dataDir()).toBe(path.join(home, ".divedeck"));
    expect(pythonDbPath()).toBe(path.join(home, ".ai-diving-monitor", "dives.db"));
    // Only the folder of the AI Diving Monitor days exists: it is still used.
    fs.mkdirSync(path.join(home, ".ai-diving-monitor"));
    expect(dataDir()).toBe(path.join(home, ".ai-diving-monitor"));
    fs.mkdirSync(path.join(home, ".divedeck"));
    expect(dataDir()).toBe(path.join(home, ".divedeck"));
  });

  it("still reads the AI Diving Monitor variables, the DiveDeck ones first", () => {
    delete process.env.DIVEDECK_HOME;
    process.env.AI_DIVING_MONITOR_HOME = path.join(home, "old");
    expect(dataDir()).toBe(path.join(home, "old"));
    process.env.DIVEDECK_HOME = path.join(home, "new");
    expect(dataDir()).toBe(path.join(home, "new"));
  });
});

/** A database with the Python version's schema (storage.py, tag v0.1-python). */
function pythonDatabase(file: string, files: { name: string; content: Uint8Array; summaries?: Record<number, string> }[]) {
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE files (id INTEGER PRIMARY KEY AUTOINCREMENT, filename TEXT NOT NULL, format TEXT NOT NULL,
      sha256 TEXT NOT NULL UNIQUE, content BLOB NOT NULL, imported_at TEXT NOT NULL);
    CREATE TABLE dives (id INTEGER PRIMARY KEY AUTOINCREMENT, file_id INTEGER NOT NULL, fingerprint TEXT NOT NULL UNIQUE,
      start TEXT, site TEXT, max_depth_m REAL, duration_s REAL, data TEXT NOT NULL, analysis TEXT NOT NULL, ai_summary TEXT);`);
  for (const [i, f] of files.entries()) {
    db.prepare("INSERT INTO files (filename, format, sha256, content, imported_at) VALUES (?, 'uddf', ?, ?, '2026-10-01')").run(
      f.name, String(i), f.content,
    );
    const fileId = Number(db.prepare("SELECT max(id) AS id FROM files").get()!.id);
    let dives: ReturnType<typeof parseUddf> = [];
    try {
      dives = parseUddf(f.content);
    } catch {
      // A file the Python version stored but no parser reads any more: no dive rows.
    }
    dives.forEach((dive, n) => {
      db.prepare("INSERT INTO dives (file_id, fingerprint, data, analysis, ai_summary) VALUES (?, ?, '{}', '{}', ?)").run(
        fileId, fingerprint(dive), f.summaries?.[n] ?? null,
      );
    });
  }
  db.close();
}

describe("migrateFromPython", () => {
  it("copies every dive and review once, and leaves the database as it was", async () => {
    const database = path.join(home, "dives.db");
    pythonDatabase(database, [
      { name: "spring-2026.uddf", content: SPRING, summaries: { 1: "Python review" } },
      { name: "broken.uddf", content: new TextEncoder().encode("<html/>") },
      { name: "sw.uddf", content: SHEARWATER },
    ]);
    const before = fs.readFileSync(database);

    const report = await migrateFromPython(store, database);
    expect(report).toMatchObject({ files: 3, added: 6, alreadyThere: 0, reviews: 1 });
    expect(report.failed).toEqual([{ fileName: "broken.uddf", error: expect.stringContaining("expected <uddf>") }]);

    const dives = await store.list();
    expect(dives).toHaveLength(6);
    const reviewed = dives.filter((d) => d.review);
    expect(reviewed.map((d) => [d.review?.markdown, d.legacyId])).toEqual([["Python review", 2]]);

    const again = await migrateFromPython(store, database);
    expect(again).toMatchObject({ added: 0, alreadyThere: 6, reviews: 0 });
    expect(fs.readFileSync(database).equals(before)).toBe(true);
  });

  it("keeps a review written since the migration", async () => {
    const database = path.join(home, "dives.db");
    pythonDatabase(database, [{ name: "sw.uddf", content: SHEARWATER, summaries: { 0: "old" } }]);
    const [id] = (await store.importFile("sw.uddf", SHEARWATER)).added;
    await store.saveReview(id, "new");
    expect((await migrateFromPython(store, database)).reviews).toBe(0);
    expect((await store.get(id))?.review?.markdown).toBe("new");
  });
});
