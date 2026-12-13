import { DiveStore } from "@/lib/server/diveStore";
import { assertSameOrigin, handle, HttpError } from "@/lib/server/http";
import { KitStore } from "@/lib/server/kitStore";
import { type ImportLine, importUpload } from "@/lib/server/phoneImport";
import { TripStore } from "@/lib/server/tripStore";

const MAX_BYTES = 50 * 1024 * 1024;

/** Uploads one or more .uddf files, or the file the phone app sends (multipart form, field "files"). */
export const POST = handle(async (req) => {
  assertSameOrigin(req);
  const form = await req.formData().catch(() => {
    throw new HttpError(400, "Send the files as a multipart form.");
  });
  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  if (!files.length) throw new HttpError(400, "No files in the upload.");
  const stores = { dives: new DiveStore(), trips: new TripStore(), kit: new KitStore() };
  const results: ImportLine[] = [];
  for (const file of files) {
    if (file.size > MAX_BYTES) {
      results.push({ file: file.name, error: "The file is larger than 50 MB." });
      continue;
    }
    results.push(...(await importUpload(file.name, new Uint8Array(await file.arrayBuffer()), stores)));
  }
  return { results };
});
