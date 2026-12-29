import { z } from "zod";
import { assertLocal, handle, HttpError, readBody } from "@/lib/server/http";
import { KitStore } from "@/lib/server/kitStore";
import { TripStore } from "@/lib/server/tripStore";
import { fromTripDeck, isTripId } from "@/lib/trip";
import { type Wish, wishCardId } from "@/lib/wishes";

type Ctx = { params: Promise<{ id: string }> };

const text = z.string().max(300).optional();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
const time = z.string().regex(/^\d{2}:\d{2}$/).optional();

const body = z.object({
  name: z.string().trim().min(1).max(300),
  destination: text,
  startDate: date,
  endDate: date,
  flights: z.array(z.object({ date: date.unwrap(), time, from: text, to: text })).max(100),
  /** TripDeck's sum of what the diving costs. */
  diveCost: z.object({ amount: z.number().min(0).max(1e9), currency: z.string().regex(/^[A-Z]{3}$/) }).nullable().optional(),
  dives: z
    .array(
      z.object({
        itemId: z.string().min(1).max(64),
        title: z.string().max(300),
        day: z.number().int().min(1).optional(),
        date,
        startTime: time,
        site: text,
        center: text,
        lat: z.number().min(-90).max(90).optional(),
        lng: z.number().min(-180).max(180).optional(),
        maxDepthM: z.number().min(0).max(350).optional(),
        gas: z.string().max(60).optional(),
        dives: z.number().int().min(1).max(10).optional(),
      }),
    )
    .max(200),
});

/**
 * TripDeck on this computer sends the trip's dive cards and flights as they are now, when the diver
 * switched the connection on there. What DiveDeck adds to them stays; a trip added here is not touched.
 */
export const PUT = handle(async (req, { params }: Ctx) => {
  assertLocal(req);
  const { id } = await params;
  if (!isTripId(id)) throw new HttpError(400, `Invalid trip id "${id}".`);
  const plan = await readBody(req, body);
  const trips = new TripStore();
  const saved = await trips.get(id);
  if (saved?.own) throw new HttpError(409, "This trip was added in DiveDeck and is changed there.");
  await trips.save(fromTripDeck(saved, { id, ...plan }));
  // TripDeck has taken the sites sent from the wish list.
  const kits = new KitStore(trips.backend);
  const kit = await kits.get();
  const cards = new Set(plan.dives.map((d) => d.itemId));
  const arrived = (w: Wish) => w.tripId === id && cards.has(wishCardId(w.id));
  if (kit.wishes?.some(arrived)) await kits.update({ wishes: kit.wishes.map((w) => (arrived(w) ? { ...w, tripId: undefined } : w)) });
  return { id };
});
