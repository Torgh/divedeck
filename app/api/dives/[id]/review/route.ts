import { z } from "zod";
import { REVIEW_MAX } from "@/lib/record";
import { DiveStore } from "@/lib/server/diveStore";
import { assertLocal, handle, readBody } from "@/lib/server/http";

type Ctx = { params: Promise<{ id: string }> };

/** Saves a debrief the diver brought from elsewhere (Claude's app on the phone); the one before stays as an earlier version. */
export const PUT = handle(async (req, { params }: Ctx) => {
  assertLocal(req);
  const { id } = await params;
  const { markdown } = await readBody(req, z.object({ markdown: z.string().trim().min(1).max(REVIEW_MAX) }));
  const record = await new DiveStore().saveReview(id, markdown);
  return { review: record.review };
});
