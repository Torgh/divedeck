import { assertLocal, handle, HttpError } from "@/lib/server/http";
import { searchTripSites } from "@/lib/server/siteSearch";
import { TripStore } from "@/lib/server/tripStore";
import { TripInputError } from "@/lib/trip";

type Ctx = { params: Promise<{ id: string }> };

const RADII = [10, 30, 60];

/** Dive sites on OpenStreetMap around the trip's place, or the one in `?place=`, within `?km=`. */
export const GET = handle(async (req, { params }: Ctx) => {
  assertLocal(req);
  const { id } = await params;
  const query = new URL(req.url).searchParams;
  const km = Number(query.get("km") ?? 30);
  if (!RADII.includes(km)) throw new HttpError(400, "Invalid request: km is 10, 30 or 60.");
  const plan = await new TripStore().get(id);
  if (!plan) throw new HttpError(404, `No saved trip with id ${id}.`);
  try {
    return await searchTripSites(plan, (query.get("place") ?? "").trim().slice(0, 200), km);
  } catch (err) {
    if (err instanceof TripInputError) throw err;
    console.warn("Dive sites:", err);
    throw new HttpError(503, "The map service can't be reached or is busy.");
  }
});
