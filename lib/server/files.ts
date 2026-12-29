import fs from "node:fs/promises";
import path from "node:path";
import { locksDir } from "./paths";

/** Writes atomically (temp file + rename), so a crash never leaves half a file. */
export async function writeFileAtomic(file: string, data: string | Uint8Array): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now().toString(36)}.tmp`;
  await fs.writeFile(tmp, data, { mode: 0o600 });
  await fs.rename(tmp, file);
}

export async function readJson<T>(file: string): Promise<T | undefined> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
  } catch {
    return undefined;
  }
}

/** A lock not touched for this long was left behind by a crashed process. */
export const STALE_MS = 30_000;
/** A holder touches its lock this often, so a slow save (Google Drive) never looks abandoned. */
const TOUCH_MS = 5_000;
const WAIT_MS = 20_000;
/**
 * While a lock is being removed, Windows answers "no access" instead of "it exists". That passes in a
 * moment; one that lasts this long is a real lack of access.
 */
const DENIED_MS = 2_000;
const DENIED = ["EPERM", "EACCES", "EBUSY"];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class LockTimeoutError extends Error {}

let lockSeq = 0;
const isStale = (mtimeMs: number) => Date.now() - mtimeMs > STALE_MS;

/**
 * Takes over a lock left by a crashed process. Renaming it away is atomic, so of two waiters that both
 * saw it stale only one gets it; if a live holder took the lock in between, it is put back.
 */
async function breakStale(file: string): Promise<void> {
  const aside = `${file}.${process.pid}.${++lockSeq}.stale`;
  try {
    await fs.rename(file, aside);
  } catch {
    return; // another waiter got there first
  }
  const stat = await fs.stat(aside).catch(() => undefined);
  if (stat && !isStale(stat.mtimeMs)) {
    // Not the stale lock any more: someone took it between our stat and rename. Give it back.
    await fs.link(aside, file).catch(() => undefined);
  }
  await fs.rm(aside, { force: true });
}

/**
 * Runs `fn` while holding this computer's lock on `name`. The MCP server and the web app are separate
 * processes that both read a dive, change it and write it back; without the lock the later write
 * would silently drop the other's change. The holder keeps the lock fresh while `fn` runs and removes
 * it only if it is still its own.
 */
export async function withLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  await fs.mkdir(locksDir(), { recursive: true });
  const file = path.join(locksDir(), `${name}.lock`);
  const owner = `${process.pid} ${++lockSeq} ${new Date().toISOString()}`;
  const deadline = Date.now() + WAIT_MS;
  let deniedSince: number | undefined;
  for (;;) {
    try {
      await fs.writeFile(file, owner, { flag: "wx" });
      break;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code ?? "";
      if (DENIED.includes(code)) {
        deniedSince ??= Date.now();
        if (Date.now() - deniedSince > DENIED_MS) throw err;
        await sleep(20 + Math.random() * 40);
        continue;
      }
      if (code !== "EEXIST") throw err;
      deniedSince = undefined;
      const stat = await fs.stat(file).catch(() => undefined);
      if (stat && isStale(stat.mtimeMs)) {
        await breakStale(file);
        continue;
      }
      if (Date.now() > deadline) throw new LockTimeoutError("Another save of this dive is taking too long. Try again.");
      await sleep(20 + Math.random() * 40);
    }
  }
  const touch = setInterval(() => {
    const now = new Date();
    fs.utimes(file, now, now).catch(() => undefined);
  }, TOUCH_MS);
  touch.unref?.();
  try {
    return await fn();
  } finally {
    clearInterval(touch);
    const holder = await fs.readFile(file, "utf8").catch(() => undefined);
    if (holder === owner) await fs.rm(file, { force: true });
  }
}
