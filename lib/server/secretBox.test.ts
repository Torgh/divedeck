import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isolateEnv, restoreEnv } from "../../test-env";
import { accessToken, disconnect, exchangeCode, GOOGLE_DRIVE_FILE_SCOPE, googleAccount, savedSignIn, signInUnsealed } from "./cloudAuth";
import { updateSettings } from "./config";
import { type KeyStore, seal, unseal, setKeyStore } from "./secretBox";

let home: string;
const saved = { ...process.env };

/** A key store kept in memory, counting how often it is asked. */
function fakeStore(name = "fake") {
  let key: Buffer | undefined;
  const calls = { get: 0, create: 0 };
  const store: KeyStore = {
    name,
    get: () => (calls.get++, key),
    create: () => (calls.create++, (key = crypto.randomBytes(32))),
  };
  return { store, calls };
}

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "adm-seal-"));
  isolateEnv(home);
});

afterEach(() => {
  setKeyStore(undefined);
  vi.unstubAllGlobals();
  restoreEnv(saved);
  fs.rmSync(home, { recursive: true, force: true });
});

describe("secretBox", () => {
  it("seals and opens text, asking the key store once", () => {
    const { store, calls } = fakeStore();
    setKeyStore(store);
    const sealed = seal("refresh-token-1");
    expect(sealed).not.toContain("refresh-token-1");
    expect(unseal(sealed)).toBe("refresh-token-1");
    expect(unseal(seal("again"))).toBe("again");
    expect(calls).toEqual({ get: 1, create: 1 });
  });

  it("leaves text plain without a key store, and plain text as it is", () => {
    setKeyStore(null);
    expect(seal("plain")).toBe("plain");
    expect(unseal('{"refreshToken":"r"}')).toBe('{"refreshToken":"r"}');
  });

  it("can't open text sealed with another key or by another store", () => {
    setKeyStore(fakeStore().store);
    const sealed = seal("secret");
    setKeyStore(fakeStore().store);
    expect(unseal(sealed)).toBeUndefined();
    setKeyStore(fakeStore("other").store);
    expect(unseal(sealed)).toBeUndefined();
    setKeyStore(null);
    expect(unseal(sealed)).toBeUndefined();
  });

  it.runIf(process.platform === "win32")("uses DPAPI on Windows, with the key protected in the data folder", () => {
    setKeyStore(undefined);
    delete process.env.DIVEDECK_SECRET_STORE;
    const sealed = seal("refresh-token-dpapi");
    expect(JSON.parse(sealed)).toMatchObject({ format: "divedeck/sealed", store: "dpapi" });
    const blob = fs.readFileSync(path.join(home, "secret-key.dpapi"), "utf8");
    expect(blob.length).toBeGreaterThan(100);
    setKeyStore(undefined); // a new process: the key comes back from DPAPI
    expect(unseal(sealed)).toBe("refresh-token-dpapi");
    // Four starts of PowerShell at most, 20 s each.
  }, 100_000);
});

describe("the Google sign-in on disk", () => {
  const file = () => path.join(home, "google-token.json");
  const tokenResponse = (over: object) =>
    Response.json({ access_token: "access-2", expires_in: 3600, refresh_token: "refresh-2", scope: `openid ${GOOGLE_DRIVE_FILE_SCOPE}`, ...over });

  it("is sealed when saved and read back", async () => {
    setKeyStore(fakeStore().store);
    await updateSettings({ googleClientId: "id-1", googleClientSecret: "secret-1" });
    vi.stubGlobal("fetch", vi.fn(async () => tokenResponse({})));
    await exchangeCode({ code: "c", verifier: "v", redirectUri: "http://localhost:3001/cb" });
    expect(fs.readFileSync(file(), "utf8")).not.toContain("refresh-2");
    expect(googleAccount()).toEqual({ email: undefined });
    expect(await accessToken()).toBe("access-2");
    // The phone build gets the token itself, opened.
    expect(savedSignIn()).toEqual({ refreshToken: "refresh-2", email: undefined });
  });

  it("seals a sign-in saved before sealing, and revokes the real token on disconnect", async () => {
    setKeyStore(fakeStore().store);
    fs.writeFileSync(file(), JSON.stringify({ refreshToken: "refresh-old", accessToken: "a", expiresAt: Date.now() + 3600_000, email: "diver@example.com" }));
    expect(googleAccount()).toEqual({ email: "diver@example.com" });
    expect(fs.readFileSync(file(), "utf8")).not.toContain("refresh-old");

    const fetch = vi.fn(async () => new Response(null));
    vi.stubGlobal("fetch", fetch);
    await disconnect();
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toContain("token=refresh-old");
    expect(fs.existsSync(file())).toBe(false);
  });

  it("says when it stays in plain text because the key store failed, and seals it once the store works", async () => {
    expect(signInUnsealed()).toBe(false); // not signed in
    const { store } = fakeStore();
    setKeyStore({ ...store, create: () => undefined });
    fs.writeFileSync(file(), JSON.stringify({ refreshToken: "refresh-old", email: "diver@example.com" }));
    expect(signInUnsealed()).toBe(true);
    expect(googleAccount()).toEqual({ email: "diver@example.com" });

    setKeyStore(store);
    expect(signInUnsealed()).toBe(false);
    expect(fs.readFileSync(file(), "utf8")).not.toContain("refresh-old");
  });

  it("doesn't warn where sealing is turned off or the system has no key store", () => {
    setKeyStore(null);
    fs.writeFileSync(file(), JSON.stringify({ refreshToken: "refresh-old" }));
    expect(signInUnsealed()).toBe(false);
  });

  it("counts as not connected when sealed on another computer", async () => {
    setKeyStore(fakeStore().store);
    fs.writeFileSync(file(), seal(JSON.stringify({ refreshToken: "r" })));
    setKeyStore(fakeStore().store);
    expect(googleAccount()).toBeUndefined();
    expect(savedSignIn()).toBeUndefined();
    expect(await accessToken()).toBeUndefined();
  });
});
