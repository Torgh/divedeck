import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readExport } from "../exportFile";
import { activeBackend, type Backend, FolderBackend } from "./backends";
import { DiveStore } from "./diveStore";
import { buildPhoneDives, phoneFile as phoneUddf } from "../phoneDives";
import { noEdits, withDetailsChange } from "../phoneEdits";
import {
  forgetFromPhoneLooks,
  FROM_PHONE_FILE_NAME,
  PHONE_FILE_DELAY_MS,
  PHONE_FILE_NAME,
  phoneFileLocation,
  phoneFileStatus,
  takeFromPhone,
  withPhoneFile,
  writePhoneFile,
} from "./phoneFile";
import { isolateEnv, restoreEnv } from "../../test-env";

const ROOT = path.resolve(__dirname, "..", "..");
const SPRING = new Uint8Array(fs.readFileSync(path.join(ROOT, "examples", "spring-2026.uddf")));
const saved = { ...process.env };
let home: string;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "adm-phone-file-"));
  for (const name of Object.keys(process.env)) if (/^ONEDRIVE/i.test(name)) delete process.env[name];
  isolateEnv(home);
});

afterEach(() => {
  vi.useRealTimers();
  forgetFromPhoneLooks();
  restoreEnv(saved);
  fs.rmSync(home, { recursive: true, force: true });
});

const phoneFile = () => path.join(home, "phone", PHONE_FILE_NAME);
const readPhoneFile = () => readExport(JSON.parse(fs.readFileSync(phoneFile(), "utf-8")));

describe("the phone's file", () => {
  it("holds the whole log, as the export for the phone does", async () => {
    const backend = new FolderBackend("local", home);
    await new DiveStore(backend).importFile("spring.uddf", SPRING);
    await writePhoneFile(backend, new Date("2026-11-22T12:00:00Z"));
    const file = readPhoneFile();
    expect(file.exportedAt).toBe("2026-11-22T12:00:00.000Z");
    expect(file.dives).toHaveLength(5);
    expect(phoneFileLocation(backend)).toBe(phoneFile());
  });

  it("is written once the changes to the log settle, and not for the original files", async () => {
    process.env.DIVEDECK_PHONE_FILE = "on";
    vi.useFakeTimers();
    const backend = withPhoneFile(new FolderBackend("local", home));
    await backend.write("originals", "x.uddf", "x");
    await vi.advanceTimersByTimeAsync(PHONE_FILE_DELAY_MS + 100);
    expect(fs.existsSync(phoneFile())).toBe(false);

    await new DiveStore(backend).importFile("spring.uddf", SPRING);
    await vi.advanceTimersByTimeAsync(PHONE_FILE_DELAY_MS - 500);
    expect(fs.existsSync(phoneFile())).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    vi.useRealTimers();
    await vi.waitFor(() => expect(fs.existsSync(phoneFile())).toBe(true));
    expect(readPhoneFile().dives).toHaveLength(5);
  });

  it("is kept by the storage the app and the MCP server use, unless turned off", () => {
    expect(activeBackend()).not.toBeInstanceOf(FolderBackend);
    expect(activeBackend().location).toBe(home);
  });
});

describe("what the phone sends back", () => {
  const AT = "2026-12-01T10:00:00.000Z";

  it("is saved from the file next to the phone's file, which is then removed", async () => {
    const backend = new FolderBackend("local", home);
    const { file, records } = phoneUddf("spring.uddf", SPRING, AT);
    const edits = withDetailsChange(noEdits(), records[0].id, { site: "Koparki" }, AT);
    await backend.write("phone", FROM_PHONE_FILE_NAME, JSON.stringify({ ...buildPhoneDives([file], AT), version: 2, edits }));

    const lines = await takeFromPhone(backend);
    expect(lines?.find((l) => l.added !== undefined)?.added).toBe(5);
    expect(lines?.find((l) => l.dives !== undefined)?.dives).toBe(1);
    expect(fs.existsSync(path.join(home, "phone", FROM_PHONE_FILE_NAME))).toBe(false);
    expect((await new DiveStore(backend).get(records[0].id))?.details.site).toBe("Koparki");
    expect((await phoneFileStatus()).fromPhone?.lines).toEqual(lines);
  });

  it("is looked for at most every half minute, and nothing there is nothing to do", async () => {
    const backend = new FolderBackend("local", home);
    expect(await takeFromPhone(backend, 1_000_000)).toBeNull();
    await backend.write("phone", FROM_PHONE_FILE_NAME, JSON.stringify(buildPhoneDives([phoneUddf("spring.uddf", SPRING, AT).file], AT)));
    expect(await takeFromPhone(backend, 1_010_000)).toBeNull();
    expect(await takeFromPhone(backend, 1_031_000)).not.toBeNull();
  });

  it("is removed also when it can't be read, so it isn't tried again and again", async () => {
    const backend = new FolderBackend("local", home);
    await backend.write("phone", FROM_PHONE_FILE_NAME, "not json");
    const lines = await takeFromPhone(backend);
    expect(lines?.[0].error).toMatch(/valid JSON/);
    expect(fs.existsSync(path.join(home, "phone", FROM_PHONE_FILE_NAME))).toBe(false);
  });
});

describe("the phone file's status", () => {
  it("notes the last write, and a failure until the next write works", async () => {
    const backend = new FolderBackend("local", home);
    await writePhoneFile(backend, new Date("2026-12-01T10:00:00Z"));
    expect(await phoneFileStatus()).toEqual({ writtenAt: "2026-12-01T10:00:00.000Z" });

    const broken: Backend = {
      kind: backend.kind,
      location: backend.location,
      list: (area) => backend.list(area),
      read: (area, name) => backend.read(area, name),
      remove: (area, name) => backend.remove(area, name),
      write: async () => {
        throw new Error("disk full");
      },
    };
    await expect(writePhoneFile(broken)).rejects.toThrow("disk full");
    expect((await phoneFileStatus()).failed?.message).toBe("disk full");

    await writePhoneFile(backend, new Date("2026-12-01T11:00:00Z"));
    const status = await phoneFileStatus();
    expect(status.failed).toBeUndefined();
    expect(status.writtenAt).toBe("2026-12-01T11:00:00.000Z");
  });
});
