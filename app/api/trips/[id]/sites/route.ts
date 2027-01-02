import { z } from "zod";
import { assertLocal, handle, HttpError, readBody } from "@/lib/server/http";
import { TripStore } from "@/lib/server/tripStore";
import { addSite, chooseSites, TripInputError } from "@/lib/trip";

type Ctx = { params: Promise<{ id: string }> };

const change = z.object({ siteId: z.string().min(1).max(80), status: z.enum(["proposed", "chosen", "dropped"]) });

/** The diver chooses a proposed dive site, drops it, or puts it back among the proposals. */
export const POST = handle(async (req, { params }: Ctx) => {
  assertLocal(req);
  const { id } = await params;
  const { siteId, status } = await readBody(req, change);
  const trips = new TripStore();
  if (!(await trips.get(id))) throw new HttpError(404, `No saved trip with id ${id}.`);
  try {
    const plan = await trips.update(id, (p) => chooseSites(p, { [status]: [siteId] }));
    return { status: plan.sites!.find((s) => s.id === siteId)!.status };
  } catch (err) {
    if (err instanceof TripInputError) throw new HttpError(404, err.message);
    throw err;
  }
});

const depth = z.number().min(0).max(200).optional();
const found = z.object({
  id: z.string().min(1).max(80),
  name: z.string().trim().min(1).max(200),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  minDepthM: depth,
  maxDepthM: depth,
  type: z.string().max(40).optional(),
  entry: z.string().max(40).optional(),
  source: z.string().max(500).regex(/^https:\/\//).optional(),
});

/** Adds a site the diver found (sites/search) to the trip, chosen. */
export const PUT = handle(async (req, { params }: Ctx) => {
  assertLocal(req);
  const { id } = await params;
  const site = await readBody(req, found);
  const trips = new TripStore();
  if (!(await trips.get(id))) throw new HttpError(404, `No saved trip with id ${id}.`);
  await trips.update(id, (p) => addSite(p, site));
  return { added: site.id };
});
