import { DiveStore } from "@/lib/server/diveStore";
import { fillConditions } from "@/lib/server/conditionsSource";
import { assertLocal, assertSameOrigin, handle } from "@/lib/server/http";

type Ctx = { params: Promise<{ id: string }> };

/** Looks up the weather and sea at the dive's place and hour (Open-Meteo) and saves them on the dive. */
export const POST = handle(async (req, { params }: Ctx) => {
  assertLocal(req);
  assertSameOrigin(req);
  const { id } = await params;
  return { conditions: await fillConditions(id) };
});

/** Forgets them (a wrong place). */
export const DELETE = handle(async (req, { params }: Ctx) => {
  assertLocal(req);
  assertSameOrigin(req);
  const { id } = await params;
  await new DiveStore().update(id, (r) => {
    delete r.details.conditions;
  });
  return { removed: true };
});
