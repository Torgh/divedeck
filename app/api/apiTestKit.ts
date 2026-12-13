/** Helpers for the API tests: requests as Next.js makes them, and a temporary data folder per test. */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach } from "vitest";
import { isolateEnv, restoreEnv } from "../../test-env";

export const ROOT = path.resolve(__dirname, "..", "..");
export const URL_BASE = "http://localhost:3001";

export const req = (
  p: string,
  init: RequestInit & { headers?: Record<string, string> } = {},
) =>
  new Request(URL_BASE + p, {
    ...init,
    headers: { host: "localhost:3001", ...init.headers },
  });
export const json = (p: string, method: string, body: unknown) =>
  req(p, {
    method,
    body: JSON.stringify(body),
    headers: { "content-type": "application/json", origin: URL_BASE },
  });
export const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
export const read = async (res: Response) =>
  [res.status, await res.json()] as const;

export function upload(
  files: { name: string; data: Uint8Array | string }[],
  origin: string | null = URL_BASE,
) {
  const form = new FormData();
  for (const f of files)
    form.append("files", new File([f.data as BlobPart], f.name));
  return req("/api/import", {
    method: "POST",
    body: form,
    headers: origin ? { origin } : {},
  });
}

/** A fresh data folder for each test, the environment restored after; returns the folder of the running test. */
export function tempHomePerTest(): () => string {
  const saved = { ...process.env };
  let home = "";
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "adm-api-"));
    isolateEnv(home);
  });
  afterEach(() => {
    restoreEnv(saved);
    fs.rmSync(home, { recursive: true, force: true });
  });
  return () => home;
}
