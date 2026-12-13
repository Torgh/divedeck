import { z } from "zod";
import { assertLocal, handle, readBody } from "@/lib/server/http";
import { renameSite } from "@/lib/server/siteRename";

/** Renames a site, or merges several into one, on every dive at them. */
export const POST = handle(async (req) => {
  assertLocal(req);
  const { from, to, location } = await readBody(
    req,
    z.object({ from: z.array(z.string().max(200)).min(1).max(50), to: z.string().trim().min(1).max(200), location: z.string().max(200).optional() }),
  );
  return { changed: await renameSite(from, to, location) };
});
