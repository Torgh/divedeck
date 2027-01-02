import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeFilesystem } from "./phoneTestKit";
import { shareFile, shareText } from "./share";
import { onSharedFile, printPage, saveFile } from "./tools";

/** Files on their way out of the app (the share sheet) and in from other apps, and printing. */

const phone = vi.hoisted(() => ({
  native: true,
  filesystem: {} as object,
  share: (async () => undefined) as (what: object) => Promise<void>,
  tools: { print: (async () => undefined) as (o: object) => Promise<void>, save: (async () => ({ saved: true })) as (o: object) => Promise<{ saved: boolean }>, listener: null as null | ((file: object) => void) },
}));
vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => phone.native, getPlatform: () => (phone.native ? "android" : "web"), convertFileSrc: (p: string) => `https://localhost${p}` },
  registerPlugin: () => ({
    print: (o: object) => phone.tools.print(o),
    save: (o: object) => phone.tools.save(o),
    addListener: async (_: string, listener: (file: object) => void) => {
      phone.tools.listener = listener;
      return { remove: async () => void (phone.tools.listener = null) };
    },
  }),
}));
vi.mock("@capacitor/filesystem", () => ({
  Directory: { Data: "DATA", Cache: "CACHE" },
  Encoding: { UTF8: "utf8" },
  get Filesystem() {
    return phone.filesystem;
  },
}));
vi.mock("@capacitor/share", () => ({ Share: { share: (what: object) => phone.share(what) } }));

let disk: FakeFilesystem;
beforeEach(() => {
  disk = new FakeFilesystem();
  phone.filesystem = disk.api;
  phone.native = true;
});
afterEach(() => vi.unstubAllGlobals());

describe("sharing", () => {
  it("hands over a file from the cache, not from the app's own data", async () => {
    const share = (phone.share = vi.fn(async () => undefined));
    await shareFile("dives.csv", "a,b", "text/csv");
    expect(share).toHaveBeenCalledWith({ title: "dives.csv", files: ["file:///CACHE/dives.csv"] });
    expect(Object.fromEntries(disk.files)).toEqual({ "CACHE/dives.csv": "a,b" });
  });

  it("is no error when the diver closes the share sheet, but is when it fails", async () => {
    phone.share = async () => Promise.reject(new Error("Share canceled"));
    await expect(shareText("hello", "Title")).resolves.toBeUndefined();
    phone.share = async () => Promise.reject(new Error("No app"));
    await expect(shareText("hello", "Title")).rejects.toThrow("No app");
  });

  it("downloads in a desktop browser", async () => {
    phone.native = false;
    const link = { click: vi.fn() } as { click: () => void; download?: string };
    vi.stubGlobal("document", { createElement: () => link });
    await shareFile("dives.csv", "a,b");
    expect(link.click).toHaveBeenCalledOnce();
    expect(link.download).toBe("dives.csv");
    expect(disk.files.size).toBe(0);
  });
});

it("saves a file where the diver says, and leaves no copy of it behind", async () => {
  let waiting: string | undefined;
  phone.tools.save = async () => {
    waiting = disk.files.get("CACHE/backup.json");
    return { saved: false };
  };
  expect(await saveFile("backup.json", "{}")).toBe(false);
  expect(waiting).toBe("{}");
  phone.tools.save = async () => Promise.reject(new Error("no room"));
  await expect(saveFile("backup.json", "{}")).rejects.toThrow("no room");
  expect(disk.files.size).toBe(0);
});

describe("a file from another app", () => {
  const next = () => {
    let stop = () => {};
    const file = new Promise<File | null>((take) => (stop = onSharedFile(take)));
    return { file, stop: () => stop() };
  };

  it("comes with its name and content", async () => {
    vi.stubGlobal("fetch", async (url: string) => new Response(`from ${url}`));
    const { file, stop } = next();
    phone.tools.listener!({ name: "dive.uddf", path: "/cache/dive" });
    const got = (await file)!;
    expect([got.name, await got.text()]).toEqual(["dive.uddf", "from https://localhost/cache/dive"]);
    stop();
    await vi.waitFor(() => expect(phone.tools.listener).toBeNull());
  });

  it.each([
    ["the phone couldn't copy it", { name: "x", failed: true }, async () => new Response("")],
    ["it is gone", { name: "x", path: "/x" }, async () => new Response("", { status: 404 })],
    ["reading fails", { name: "x", path: "/x" }, async () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("says so when %s", async (_, shared, fetch) => {
    vi.stubGlobal("fetch", fetch);
    const { file } = next();
    phone.tools.listener!(shared);
    expect(await file).toBeNull();
  });

  it("isn't waited for in a desktop browser", () => {
    phone.native = false;
    phone.tools.listener = null;
    onSharedFile(() => undefined)();
    expect(phone.tools.listener).toBeNull();
  });
});

it("prints with Android's window on the phone, else with the browser's", async () => {
  const android = (phone.tools.print = vi.fn(async () => undefined));
  const browser = vi.fn();
  vi.stubGlobal("window", { print: browser });
  await printPage("Dive 1");
  expect(android).toHaveBeenCalledWith({ name: "Dive 1" });
  expect(browser).not.toHaveBeenCalled();
  phone.native = false;
  await printPage("Dive 1");
  expect(browser).toHaveBeenCalledOnce();
});
