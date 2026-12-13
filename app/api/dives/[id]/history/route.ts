import { z } from "zod";
import { DiveStore } from "@/lib/server/diveStore";
import { assertLocal, handle, HttpError, readBody } from "@/lib/server/http";
import { logVersion } from "@/lib/server/version";

type Ctx = { params: Promise<{ id: string }> };

/** The earlier versions of what was filled in on a dive, each with what is different now. */
export const GET = handle(async (req, { params }: Ctx) => {
  assertLocal(req);
  const { id } = await params;
  const store = new DiveStore();
  const current = await store.get(id);
  if (!current) throw new HttpError(404, `No dive with id ${id}.`);
  const versions = (await store.versions(id)).map((v) => {
    const keys = new Set([...Object.keys(v.details), ...Object.keys(current.details)]) as Set<keyof typeof v.details>;
    const changed = [...keys].filter((k) => JSON.stringify(v.details[k]) !== JSON.stringify(current.details[k])) as string[];
    if (JSON.stringify(v.review) !== JSON.stringify(current.review)) changed.push("review");
    return { savedAt: v.savedAt, replacedAt: v.replacedAt, changed, details: v.details, hasReview: v.review !== null };
  });
  return { version: await logVersion(), versions };
});

/** Brings back an earlier version's details and debrief. */
export const POST = handle(async (req, { params }: Ctx) => {
  assertLocal(req);
  const { id } = await params;
  const { replacedAt } = await readBody(req, z.object({ replacedAt: z.string().max(40) }));
  const record = await new DiveStore().restoreVersion(id, replacedAt);
  return { details: record.details };
});
