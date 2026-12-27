import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isolateEnv, restoreEnv } from "../../test-env";

/** The system's key stores, faked: `security` (macOS), `secret-tool` (Linux), PowerShell's DPAPI. */
const vault = new Map<string, string>();
let broken = false;
/** How many of the next calls run out of time. */
let slow = 0;
const calls: { cmd: string; args: string[]; input?: string }[] = [];

vi.mock("node:child_process", () => ({
  spawnSync: (cmd: string, args: string[], opts: { input?: string }) => {
    calls.push({ cmd, args, input: opts.input });
    const ok = (stdout = "") => ({ status: 0, stdout });
    const fail = { status: 1, stdout: "" };
    if (slow > 0) return (slow--, { status: null, stdout: "", error: Object.assign(new Error("spawnSync ETIMEDOUT"), { code: "ETIMEDOUT" }) });
    if (broken) return { status: null, stdout: "", error: new Error("ENOENT") };
    if (cmd === "security" && args[0] === "find-generic-password") return vault.has("mac") ? ok(`${vault.get("mac")}\n`) : fail;
    if (cmd === "security" && args[0] === "add-generic-password") return (vault.set("mac", args[args.indexOf("-w") + 1]), ok());
    if (cmd === "secret-tool" && args[0] === "lookup") return vault.has("linux") ? ok(vault.get("linux")) : fail;
    if (cmd === "secret-tool" && args[0] === "store") return (vault.set("linux", opts.input!), ok());
    // DPAPI: "protecting" reverses the base64 text, so the blob is not the key.
    if (cmd === "powershell.exe") return ok([...(opts.input ?? "")].reverse().join(""));
    return fail;
  },
}));

const { seal, unseal, setKeyStore, TRY_AGAIN_MS } = await import("./secretBox");

let home: string;
const saved = { ...process.env };
const realPlatform = process.platform;
const onPlatform = (p: NodeJS.Platform) => {
  Object.defineProperty(process, "platform", { value: p });
  setKeyStore(undefined);
};

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "adm-seal-os-"));
  isolateEnv(home);
  delete process.env.DIVEDECK_SECRET_STORE;
  vault.clear();
  calls.length = 0;
  broken = false;
  slow = 0;
});

afterEach(() => {
  Object.defineProperty(process, "platform", { value: realPlatform });
  setKeyStore(undefined);
  restoreEnv(saved);
  fs.rmSync(home, { recursive: true, force: true });
});

describe("the system's key store", () => {
  it.each([
    ["darwin", "keychain", "security"],
    ["linux", "secret-service", "secret-tool"],
    ["win32", "dpapi", "powershell.exe"],
  ] as const)("on %s keeps the key in the %s", (platform, store, cmd) => {
    onPlatform(platform);
    const sealed = seal("refresh-token");
    expect(JSON.parse(sealed).store).toBe(store);
    expect(calls.every((c) => c.cmd === cmd)).toBe(true);
    onPlatform(platform); // a new process: the key comes back from the store
    expect(unseal(sealed)).toBe("refresh-token");
  });

  it("passes the key to secret-tool and DPAPI on stdin, never as an argument", () => {
    onPlatform("linux");
    seal("x");
    const store = calls.find((c) => c.args[0] === "store")!;
    expect(store.args.join(" ")).not.toContain(vault.get("linux")!);
    onPlatform("win32");
    seal("x");
    const key = fs.readFileSync(path.join(home, "secret-key.dpapi"), "utf8");
    expect(calls.filter((c) => c.cmd === "powershell.exe").every((c) => !c.args.join(" ").includes(key))).toBe(true);
  });

  it("stays plain when the store's tool is missing, and on other systems", () => {
    onPlatform("linux");
    broken = true;
    expect(seal("plain")).toBe("plain");
    onPlatform("freebsd");
    expect(seal("plain")).toBe("plain");
  });

  it("gives a slow PowerShell a second try, to make the key and to open it", () => {
    onPlatform("win32");
    slow = 1;
    const sealed = seal("refresh-token");
    expect(JSON.parse(sealed).store).toBe("dpapi");
    onPlatform("win32");
    slow = 1;
    expect(unseal(sealed)).toBe("refresh-token");
  });

  it("leaves a store that failed alone for a while, then tries again", () => {
    onPlatform("win32");
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      slow = 2;
      expect(seal("plain")).toBe("plain");
      expect(calls).toHaveLength(2);
      expect(seal("plain")).toBe("plain");
      expect(calls).toHaveLength(2);
      vi.setSystemTime(Date.now() + TRY_AGAIN_MS);
      expect(JSON.parse(seal("plain")).store).toBe("dpapi");
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores a store entry that isn't a key", () => {
    vault.set("mac", "not-a-key");
    onPlatform("darwin");
    const sealed = seal("t");
    expect(vault.get("mac")).toMatch(/^[0-9a-f]{64}$/);
    expect(unseal(sealed)).toBe("t");
  });
});
