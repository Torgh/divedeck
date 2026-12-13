import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { DiveStore } from "@/lib/server/diveStore";
import { assertLocal, handle, readBody } from "@/lib/server/http";
import { logVersion } from "@/lib/server/version";

/** The fictional sample log in examples/ (a diver's progression from spring to autumn). */
async function samples(): Promise<{ name: string; data: Uint8Array; sha256: string }[]> {
  const dir = path.join(process.cwd(), "examples");
  const names = (await fs.readdir(dir)).filter((n) => n.endsWith(".uddf")).sort();
  return Promise.all(
    names.map(async (name) => {
      const data = new Uint8Array(await fs.readFile(path.join(dir, name)));
      return { name, data, sha256: createHash("sha256").update(data).digest("hex") };
    }),
  );
}

/** The sample dives in the log: those imported from the sample files. */
async function sampleDives(store: DiveStore) {
  const hashes = new Set((await samples()).map((s) => s.sha256));
  return (await store.list()).filter((r) => hashes.has(r.source.sha256));
}

/** How many sample dives are in the log, so the Import page can offer to remove them. */
export const GET = handle(async (req) => {
  assertLocal(req);
  return { version: await logVersion(), inLog: (await sampleDives(new DiveStore())).length };
});

/** Loads the sample dives. */
export const POST = handle(async (req) => {
  assertLocal(req);
  await readBody(req, z.object({}));
  const store = new DiveStore();
  let added = 0;
  for (const s of await samples()) added += (await store.importFile(s.name, s.data)).added.length;
  return { added };
});

/** Takes the sample dives out of the log (to the bin, like any deleted dive). */
export const DELETE = handle(async (req) => {
  assertLocal(req);
  const store = new DiveStore();
  const dives = await sampleDives(store);
  for (const r of dives) await store.remove(r.id);
  return { removed: dives.length };
});
