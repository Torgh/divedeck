import { z } from "zod";
import { assertLocal, handle, HttpError, readBody } from "@/lib/server/http";
import { TripStore } from "@/lib/server/tripStore";
import { fromTripDeck, isTripId } from "@/lib/trip";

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
  return { id };
});
