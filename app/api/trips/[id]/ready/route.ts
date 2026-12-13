import { assertLocal, handle, HttpError } from "@/lib/server/http";
import { tripReadiness } from "@/lib/server/tripReady";
import { logVersion } from "@/lib/server/version";

type Ctx = { params: Promise<{ id: string }> };

/** Documents, packing and suits for a trip; ?water=26 checks the suits against 26 °C water. */
export const GET = handle(async (req, { params }: Ctx) => {
  assertLocal(req);
  const { id } = await params;
  const raw = new URL(req.url).searchParams.get("water");
  const water = raw === null || raw === "" ? null : Number(raw);
  if (water !== null && !(Number.isFinite(water) && water > -3 && water < 40)) throw new HttpError(400, "The water temperature is in °C, from -2 to 39.");
  const ready = await tripReadiness(id, water);
  if (!ready) throw new HttpError(404, `No saved trip with id ${id}.`);
  return { version: await logVersion(), ...ready };
});
