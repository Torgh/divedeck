import { DRILLS } from "@/lib/drills";
import { lifeSuggestions } from "@/lib/siteCatalogue";
import { z } from "zod";
import { pastLimit } from "@/lib/certs";
import { siteSuggestions } from "@/lib/diveDefaults";
import { templateOf } from "@/lib/copyPrevious";
import { DIVE_TAGS, effectiveDive, parseGas, WEIGHTINGS } from "@/lib/record";
import { TripStore } from "@/lib/server/tripStore";
import { BIN_DAYS, DiveStore } from "@/lib/server/diveStore";
import { KitStore } from "@/lib/server/kitStore";
import { assertLocal, handle, HttpError, langOf, readBody } from "@/lib/server/http";
import { logVersion } from "@/lib/server/version";
import { diveView } from "@/lib/views";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (req, { params }: Ctx) => {
  assertLocal(req);
  const { id } = await params;
  // First: a change made while the rest is read has a newer version, and the page loads again.
  const version = await logVersion();
  const [records, kit, trips] = await Promise.all([new DiveStore().list(), new KitStore().get(), new TripStore().list()]);
  const view = diveView(records, id, langOf(req));
  if (!view) throw new HttpError(404, `No dive with id ${id}.`);
  const record = records.find((r) => r.id === id)!;
  return {
    version,
    ...view,
    template: templateOf(effectiveDive(record), record.details, kit.sets.map((s) => s.id)),
    siteSuggestions: siteSuggestions(record, records, trips),
    pastCert: pastLimit(view.dive.maxDepthM, kit.certs ?? []),
    lifeSuggestions: lifeSuggestions(record, records),
  };
});

const text = z.string().max(2000).nullable().optional();
const detailsPatch = z.object({
  site: text,
  location: text,
  buddy: text,
  notes: text,
  tankVolumeL: z.number().positive().max(100).nullable().optional(),
  gas: z.string().max(40).nullable().optional(),
  gearSetId: z.string().max(60).nullable().optional(),
  ballastKg: z.number().min(0).max(40).nullable().optional(),
  water: z.enum(["fresh", "brackish", "salt"]).nullable().optional(),
  weighting: z.enum(WEIGHTINGS).nullable().optional(),
  weightingIgnored: z.boolean().nullable().optional(),
  leaveOut: z.boolean().nullable().optional(),
  feltTemp: z.enum(["cold", "ok", "warm"]).nullable().optional(),
  visibilityM: z.number().min(0).max(100).nullable().optional(),
  current: z.enum(["none", "light", "strong"]).nullable().optional(),
  ears: z.boolean().nullable().optional(),
  seasick: z.boolean().nullable().optional(),
  tags: z.array(z.enum(DIVE_TAGS)).max(DIVE_TAGS.length).nullable().optional(),
  drills: z.array(z.enum(DRILLS)).max(DRILLS.length).nullable().optional(),
  siteStars: z.number().int().min(1).max(5).nullable().optional(),
  centre: text,
  wouldReturn: z.enum(["yes", "no"]).nullable().optional(),
  marineLife: z.array(z.string().max(100)).max(100).nullable().optional(),
  photos: z
    .array(z.object({ url: z.string().url().max(2000).regex(/^https:\/\//, "Photo links are https."), caption: z.string().max(200).optional() }))
    .max(50)
    .nullable()
    .optional(),
});

/** Fills in or changes what the computer didn't record; null or "" removes a field. */
export const PATCH = handle(async (req, { params }: Ctx) => {
  assertLocal(req);
  const { id } = await params;
  const patch = await readBody(req, detailsPatch);
  let gas: { o2: number; he: number } | null | undefined = patch.gas === undefined ? undefined : null;
  if (patch.gas) {
    gas = parseGas(patch.gas);
    if (!gas) throw new HttpError(400, `Can't read the gas "${patch.gas}". Write it like air, EAN32, oxygen or Tx 18/45.`);
  }
  if (patch.gearSetId && !(await new KitStore().get()).sets.some((s) => s.id === patch.gearSetId))
    throw new HttpError(400, `No gear set with id "${patch.gearSetId}". Make it on the Gear page first.`);
  const record = await new DiveStore().updateDetails(id, { ...patch, gas });
  return { details: record.details };
});

/** Deletes the dive: it goes to the bin, where it can be restored for BIN_DAYS days. */
export const DELETE = handle(async (req, { params }: Ctx) => {
  assertLocal(req);
  const { id } = await params;
  const { deletedAt } = await new DiveStore().remove(id);
  return { deleted: id, deletedAt, days: BIN_DAYS };
});
