import { z } from "zod";
import { assertLocal, handle, HttpError, readBody } from "@/lib/server/http";
import { TripStore } from "@/lib/server/tripStore";
import { setPacked } from "@/lib/trip";

type Ctx = { params: Promise<{ id: string }> };

const ticked = z.object({ key: z.string().min(1).max(300), done: z.boolean() });

/** Ticks a line of the trip's packing list off, or back on. */
export const PUT = handle(async (req, { params }: Ctx) => {
  assertLocal(req);
  const { id } = await params;
  const { key, done } = await readBody(req, ticked);
  const trips = new TripStore();
  if (!(await trips.get(id))) throw new HttpError(404, `No saved trip with id ${id}.`);
  const plan = await trips.update(id, (p) => setPacked(p, key, done));
  return { packed: plan.packed ?? [] };
});
