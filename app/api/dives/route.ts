import { z } from "zod";
import { manualDive } from "@/lib/manualDive";
import { parseGas } from "@/lib/record";
import { DiveStore } from "@/lib/server/diveStore";
import { assertLocal, handle, HttpError, langOf, readBody } from "@/lib/server/http";
import { logVersion } from "@/lib/server/version";
import { logView } from "@/lib/views";

export const GET = handle(async (req) => {
  assertLocal(req);
  const version = await logVersion();
  const store = new DiveStore();
  return { version, dataFolder: store.backend.location, ...logView(await store.list(), langOf(req)) };
});

const text = z.string().max(2000).optional();
const manual = z.object({
  start: z.string().max(20),
  maxDepthM: z.number(),
  durationMin: z.number(),
  avgDepthM: z.number().optional(),
  minTempC: z.number().min(-5).max(45).optional(),
  startBar: z.number().min(0).max(400).optional(),
  endBar: z.number().min(0).max(400).optional(),
  tankVolumeL: z.number().positive().max(100).optional(),
  gas: z.string().max(40).optional(),
  site: text,
  location: text,
  buddy: text,
  notes: text,
});

/** Adds a dive logged by hand, without a dive computer's file. */
export const POST = handle(async (req) => {
  assertLocal(req);
  const { gas: gasText, ...input } = await readBody(req, manual);
  const gas = gasText?.trim() ? parseGas(gasText) : undefined;
  if (gas === null) throw new HttpError(400, `Can't read the gas "${gasText}". Write it like air, EAN32 or Tx 18/45.`);
  const record = await new DiveStore().addManual(manualDive({ ...input, ...(gas ? { gas } : {}) }, new Date().toISOString()));
  return { id: record.id };
});
