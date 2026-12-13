import { drillsToPractise } from "@/lib/drills";
import { z } from "zod";
import { manualDive } from "@/lib/manualDive";
import { parseGas } from "@/lib/record";
import { DiveStore } from "@/lib/server/diveStore";
import { assertLocal, handle, HttpError, langOf, readBody } from "@/lib/server/http";
import { logVersion } from "@/lib/server/version";
import { logView } from "@/lib/views";
import { kitReminders } from "@/lib/kitReminders";
import { clockFindings } from "@/lib/clockCheck";
import { localNow } from "@/lib/onTrip";
import { KitStore } from "@/lib/server/kitStore";

export const GET = handle(async (req) => {
  assertLocal(req);
  const version = await logVersion();
  const store = new DiveStore();
  const [records, kit] = await Promise.all([store.list(), new KitStore().get()]);
  return { version, dataFolder: store.backend.location, ...logView(records, langOf(req)), reminders: kitReminders(kit, new Date().toISOString().slice(0, 10)), clock: clockFindings(records, localNow()), drills: drillsToPractise(records, new Date().toISOString().slice(0, 10)) };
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
