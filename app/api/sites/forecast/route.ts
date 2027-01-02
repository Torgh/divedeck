import { z } from "zod";
import { assertLocal, handle, HttpError } from "@/lib/server/http";
import { siteConditions } from "@/lib/server/siteSources";
import { FORECAST_DAYS } from "@/lib/sites";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const query = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  start: day,
  /** The diver's own date. */
  today: day,
  days: z.coerce.number().int().min(1).max(FORECAST_DAYS),
});

/** The sea at a site on the days asked for, as far as the forecast reaches; `days` is empty inland, and `tooFar` when it doesn't reach. */
export const GET = handle(async (req) => {
  assertLocal(req);
  const parsed = query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) throw new HttpError(400, `Invalid request: ${z.prettifyError(parsed.error)}`);
  const { lat, lng, start, days, today } = parsed.data;
  try {
    const found = await siteConditions(lat, lng, start, days, today);
    const any = found.days.filter((d) => d.waveMaxM !== null || d.waterTempC !== null || d.currentMaxKmh !== null);
    return { days: any, tooFar: !found.days.length && !!found.note };
  } catch (err) {
    console.warn("Sea forecast:", err);
    throw new HttpError(503, "The weather service can't be reached.");
  }
});
