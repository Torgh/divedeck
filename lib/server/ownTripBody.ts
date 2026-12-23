import { z } from "zod";

const text = z.string().max(200).optional();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
const time = z.string().regex(/^\d{2}:\d{2}$/).optional();

/** The trip form, as it is sent to add a trip or to save one. */
export const ownTripBody = z.object({
  name: z.string().trim().min(1).max(200),
  destination: text,
  startDate: date,
  endDate: date,
  flight: z.object({ date: date.unwrap(), time }).optional(),
  dives: z
    .array(
      z.object({
        itemId: z.string().max(64).optional(),
        site: z.string().trim().min(1).max(200),
        date,
        startTime: time,
        center: text,
        maxDepthM: z.number().positive().max(200).optional(),
        gas: z.string().max(40).optional(),
        dives: z.number().int().min(1).max(10).optional(),
      }),
    )
    .max(100),
});
