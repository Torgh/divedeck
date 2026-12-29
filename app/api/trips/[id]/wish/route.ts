import { z } from "zod";
import { newTripId } from "@/lib/ownTrip";
import { assertLocal, handle, HttpError, readBody } from "@/lib/server/http";
import { KitStore } from "@/lib/server/kitStore";
import { TripStore } from "@/lib/server/tripStore";

type Ctx = { params: Promise<{ id: string }> };

const body = z.object({ wishId: z.string().min(1).max(80) });

/**
 * Puts a site from the wish list on a trip: a dive card without a date on one made here; for a TripDeck
 * trip it waits until TripDeck takes it as an idea (GET /api/trips/:id lists it under `wishes`).
 */
export const POST = handle(async (req, { params }: Ctx) => {
  assertLocal(req);
  const { id } = await params;
  const { wishId } = await readBody(req, body);
  const trips = new TripStore();
  const kits = new KitStore(trips.backend);
  const [trip, kit] = await Promise.all([trips.get(id), kits.get()]);
  if (!trip) throw new HttpError(404, `No saved trip with id ${id}.`);
  const wish = kit.wishes?.find((w) => w.id === wishId);
  if (!wish) throw new HttpError(404, `No wish with id ${wishId}.`);
  if (!trip.own) {
    await kits.update({ wishes: kit.wishes!.map((w) => (w.id === wishId ? { ...w, tripId: id } : w)) });
    return { sent: false };
  }
  await trips.update(id, (p) => {
    p.dives.push({ itemId: newTripId(), title: wish.name, site: wish.name, ...(wish.maxDepthM ? { maxDepthM: wish.maxDepthM } : {}), prep: null, loggedDiveIds: [] });
  });
  return { sent: true };
});
