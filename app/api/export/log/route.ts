import { exportName, logCsv, logUddf } from "@/lib/logExport";
import { DiveStore } from "@/lib/server/diveStore";
import { assertLocal, handle, HttpError } from "@/lib/server/http";

const TYPES = { csv: "text/csv; charset=utf-8", uddf: "application/xml; charset=utf-8" } as const;

/** The dive log to download: ?format=csv for a spreadsheet, ?format=uddf for other dive logs. */
export const GET = handle(async (req) => {
  assertLocal(req);
  const format = new URL(req.url).searchParams.get("format") ?? "csv";
  if (format !== "csv" && format !== "uddf") throw new HttpError(400, "The format is csv or uddf.");
  const records = await new DiveStore().list();
  const now = new Date().toISOString();
  return new Response(format === "csv" ? logCsv(records) : logUddf(records, now), {
    headers: {
      "content-type": TYPES[format],
      "content-disposition": `attachment; filename="${exportName(format, now)}"`,
      "cache-control": "no-store",
    },
  });
});
