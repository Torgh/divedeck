import { z } from "zod";
import { applyClockShift, MAX_SHIFT_MIN } from "@/lib/clockCheck";
import { DiveStore } from "@/lib/server/diveStore";
import { assertLocal, handle, HttpError, readBody } from "@/lib/server/http";

type Ctx = { params: Promise<{ id: string }> };

const shift = z.object({ minutes: z.number().int().min(-MAX_SHIFT_MIN).max(MAX_SHIFT_MIN) });

/** Moves the dive's start to correct the computer's clock (whole minutes, either way). */
export const POST = handle(async (req, { params }: Ctx) => {
  assertLocal(req);
  const { id } = await params;
  const { minutes } = await readBody(req, shift);
  const store = new DiveStore();
  if (!(await store.get(id))) throw new HttpError(404, `No dive with id ${id}.`);
  try {
    const record = await store.update(id, (r) => applyClockShift(r, minutes));
    return { start: record.dive.start, clockShiftMin: record.details.clockShiftMin ?? 0 };
  } catch (err) {
    if (err instanceof RangeError) throw new HttpError(400, err.message);
    throw err;
  }
});
