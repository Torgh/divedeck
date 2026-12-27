import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { dataDir } from "./paths";

/**
 * Keeps a secret (the Google refresh token) out of plain files: it is sealed with AES-256-GCM under a
 * key the operating system guards for this user. Windows: the key is protected with DPAPI and stored
 * in the data folder, so only this Windows account on this computer can open it. macOS: the key sits
 * in the login Keychain. Linux: in the Secret Service (`secret-tool`), when installed. Elsewhere, or
 * with DIVEDECK_SECRET_STORE=off, nothing is sealed and secrets stay in plain files (mode 600).
 */
export interface KeyStore {
  readonly name: string;
  /** The stored key, or undefined when there is none yet (or the store can't be reached). */
  get(): Buffer | undefined;
  /** Makes and stores a new key; undefined when the store can't keep one. */
  create(): Buffer | undefined;
}

const SEALED = "divedeck/sealed";
const ACCOUNT = "token-key";

interface Sealed {
  format: typeof SEALED;
  store: string;
  iv: string;
  tag: string;
  data: string;
}

/** What the command printed, or undefined when it failed. One that ran out of time is run again, up to `tries` times in all. */
function run(cmd: string, args: string[], input?: string, tries = 1): string | undefined {
  const res = spawnSync(cmd, args, { input, encoding: "utf8", windowsHide: true, timeout: 20_000 });
  if (tries > 1 && (res.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT") return run(cmd, args, input, tries - 1);
  return res.status === 0 && !res.error ? res.stdout.trim() : undefined;
}

// DPAPI through Windows PowerShell 5.1 (on every Windows). The key goes through stdin and stdout,
// never on a command line another process could read.
const dpapi = (method: "Protect" | "Unprotect") =>
  `Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); ` +
  `[Console]::Out.Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${method}($b,$null,'CurrentUser')))`;
// Its first start on a busy computer can take longer than the time allowed; the second is quick.
const powershell = (script: string, input: string) => run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], input, 2);

const windowsStore: KeyStore = {
  name: "dpapi",
  get() {
    const file = path.join(dataDir(), "secret-key.dpapi");
    const blob = fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim() : "";
    const key = blob ? powershell(dpapi("Unprotect"), blob) : undefined;
    return key ? Buffer.from(key, "base64") : undefined;
  },
  create() {
    const key = crypto.randomBytes(32);
    const blob = powershell(dpapi("Protect"), key.toString("base64"));
    if (!blob) return undefined;
    fs.mkdirSync(dataDir(), { recursive: true });
    fs.writeFileSync(path.join(dataDir(), "secret-key.dpapi"), blob, { mode: 0o600 });
    return key;
  },
};

const macStore: KeyStore = {
  name: "keychain",
  get() {
    const hex = run("security", ["find-generic-password", "-s", "DiveDeck", "-a", ACCOUNT, "-w"]);
    return hex && /^[0-9a-f]{64}$/.test(hex) ? Buffer.from(hex, "hex") : undefined;
  },
  create() {
    const key = crypto.randomBytes(32);
    // `security` takes the password only as an argument; it is a random key, never the token itself.
    const ok = run("security", ["add-generic-password", "-U", "-s", "DiveDeck", "-a", ACCOUNT, "-w", key.toString("hex")]);
    return ok === undefined ? undefined : key;
  },
};

const linuxStore: KeyStore = {
  name: "secret-service",
  get() {
    const hex = run("secret-tool", ["lookup", "service", "divedeck", "key", ACCOUNT]);
    return hex && /^[0-9a-f]{64}$/.test(hex) ? Buffer.from(hex, "hex") : undefined;
  },
  create() {
    const key = crypto.randomBytes(32);
    const ok = run("secret-tool", ["store", "--label=DiveDeck", "service", "divedeck", "key", ACCOUNT], key.toString("hex"));
    return ok === undefined ? undefined : key;
  },
};

let override: KeyStore | null | undefined;
/** Tests: a fake store, null for none, undefined for this system's own. */
export function setKeyStore(store: KeyStore | null | undefined) {
  override = store;
  cached.clear();
  failedAt.clear();
}

function keyStore(): KeyStore | null {
  if (override !== undefined) return override;
  if (process.env.DIVEDECK_SECRET_STORE === "off") return null;
  if (process.platform === "win32") return windowsStore;
  if (process.platform === "darwin") return macStore;
  if (process.platform === "linux") return linuxStore;
  return null;
}

/** One key per store and data folder for the life of the process: the store is asked once. */
const cached = new Map<string, Buffer>();
/**
 * When a store last couldn't make a key. The plain sign-in is sealed at a later read, but not at every
 * one: each try can hold the whole app for as long as the store takes to give up.
 */
const failedAt = new Map<string, number>();
export const TRY_AGAIN_MS = 10 * 60_000;

/** Whether secrets are meant to be sealed here: the system has a key store, and it isn't turned off. */
export const sealsHere = () => keyStore() !== null;

function key(create: boolean): { store: KeyStore; key: Buffer } | undefined {
  const store = keyStore();
  if (!store) return undefined;
  const id = `${store.name}|${dataDir()}`;
  let found = cached.get(id);
  if (!found) {
    if (create && Date.now() - (failedAt.get(id) ?? -Infinity) < TRY_AGAIN_MS) return undefined;
    found = store.get() ?? (create ? store.create() : undefined);
    if (found) cached.set(id, found);
    else if (create) failedAt.set(id, Date.now());
  }
  return found ? { store, key: found } : undefined;
}

/** The text sealed for this user on this computer, or the text as it is when there's no key store or it fails (see sealsHere). */
export function seal(text: string): string {
  const k = key(true);
  if (!k) return text;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", k.key, iv);
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  const sealed: Sealed = { format: SEALED, store: k.store.name, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), data: data.toString("base64") };
  return JSON.stringify(sealed, null, 2);
}

export const isSealed = (text: string) => {
  try {
    return (JSON.parse(text) as Partial<Sealed>).format === SEALED;
  } catch {
    return false;
  }
};

/**
 * The text a file holds: opened when sealed, as it is when it's plain. Undefined when it is sealed and
 * can't be opened here (another computer or account, or the key is gone).
 */
export function unseal(text: string): string | undefined {
  if (!isSealed(text)) return text;
  const sealed = JSON.parse(text) as Sealed;
  const k = key(false);
  if (!k || k.store.name !== sealed.store) return undefined;
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", k.key, Buffer.from(sealed.iv, "base64"));
    decipher.setAuthTag(Buffer.from(sealed.tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(sealed.data, "base64")), decipher.final()]).toString("utf8");
  } catch {
    return undefined;
  }
}
