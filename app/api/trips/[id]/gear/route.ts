import { z } from "zod";
import { WATERS } from "@/lib/kit";
import { assertLocal, handle, HttpError, readBody } from "@/lib/server/http";
import { KitStore } from "@/lib/server/kitStore";
import { TripStore } from "@/lib/server/tripStore";
import { setTripGear } from "@/lib/trip";

type Ctx = { params: Promise<{ id: string }> };

const choice = z.object({ gearSetId: z.string().min(1).max(60).nullable().optional(), water: z.enum(WATERS).nullable().optional() });

/** The gear set taken on the trip and the water dived there; null goes back to the usual. */
export const PUT = handle(async (req, { params }: Ctx) => {
  assertLocal(req);
  const { id } = await params;
  const body = await readBody(req, choice);
  const trips = new TripStore();
  if (!(await trips.get(id))) throw new HttpError(404, `No saved trip with id ${id}.`);
  if (body.gearSetId && !(await new KitStore(trips.backend).get()).sets.some((s) => s.id === body.gearSetId)) throw new HttpError(400, `No gear set with id "${body.gearSetId}". Make it on the Gear page first.`);
  const plan = await trips.update(id, (p) => setTripGear(p, body));
  return { gearSetId: plan.gearSetId ?? null, water: plan.water ?? null };
});
