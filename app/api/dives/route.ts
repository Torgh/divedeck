import { fillInManual } from "@/lib/diveDefaults";
import { drillsToPractise } from "@/lib/drills";
import { z } from "zod";
import { manualDive, refuseFuture, sameTimeDive } from "@/lib/manualDive";
import { parseGas } from "@/lib/record";
import { DiveStore } from "@/lib/server/diveStore";
import { assertLocal, handle, HttpError, langOf, readBody } from "@/lib/server/http";
import { logVersion } from "@/lib/server/version";
import { logView } from "@/lib/views";
import { kitReminders } from "@/lib/kitReminders";
import { clockFindings } from "@/lib/clockCheck";
import { localNow } from "@/lib/onTrip";
import { KitStore } from "@/lib/server/kitStore";
import { TripStore } from "@/lib/server/tripStore";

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
  gearSetId: z.string().max(60).optional(),
  ballastKg: z.number().min(0).max(40).optional(),
  water: z.enum(["fresh", "brackish", "salt"]).optional(),
  centre: text,
  /** Add it although another dive is at the same time. */
  anyway: z.boolean().optional(),
});

/** Adds a dive logged by hand, without a dive computer's file. */
export const POST = handle(async (req) => {
  assertLocal(req);
  const { gas: gasText, anyway, ...input } = await readBody(req, manual);
  const gas = gasText?.trim() ? parseGas(gasText) : undefined;
  if (gas === null) throw new HttpError(400, `Can't read the gas "${gasText}". Write it like air, EAN32 or Tx 18/45.`);
  const kit = await new KitStore().get();
  if (input.gearSetId && !kit.sets.some((s) => s.id === input.gearSetId)) throw new HttpError(400, `No gear set with id "${input.gearSetId}". Make it on the Gear page first.`);
  const store = new DiveStore();
  const at = new Date().toISOString();
  refuseFuture(input.start, at);
  const made = manualDive({ ...input, ...(gas ? { gas } : {}) }, at);
  const same = anyway ? null : sameTimeDive(await store.list(), input);
  if (same !== null) throw new HttpError(409, `There is a dive at that time already: #${same}.`);
  const record = await store.addManual(fillInManual(made, kit, await new TripStore(store.backend).list()));
  return { id: record.id };
});
