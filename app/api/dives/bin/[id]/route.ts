import { DiveStore } from "@/lib/server/diveStore";
import { assertLocal, handle } from "@/lib/server/http";

type Ctx = { params: Promise<{ id: string }> };

/** Puts a deleted dive back in the log. */
export const POST = handle(async (req, { params }: Ctx) => {
  assertLocal(req);
  const { id } = await params;
  await new DiveStore().restore(id);
  return { restored: id };
});

/** Removes a deleted dive for good. */
export const DELETE = handle(async (req, { params }: Ctx) => {
  assertLocal(req);
  const { id } = await params;
  await new DiveStore().purge(id);
  return { removed: id };
});
