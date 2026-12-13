/** What every DiveDeck tool shares: the stores, the answer format, the hints and the dive reference. */
import { z } from "zod";
import { resolveDive } from "../../lib/coach";
import { DiveStore } from "../../lib/server/diveStore";
import { KitStore } from "../../lib/server/kitStore";
import { TripStore } from "../../lib/server/tripStore";

/** The log where Settings say it is stored, looked up on every call so a change applies at once. */
export const store = () => new DiveStore();
export const trips = () => new TripStore();
export const kits = () => new KitStore();

export const text = (value: unknown) => ({
  content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value) }],
});

/** Errors become a tool answer the model can read and act on, not a protocol failure. */
export function tool<A>(fn: (args: A) => Promise<unknown>) {
  return async (args: A) => {
    try {
      return text(await fn(args));
    } catch (err) {
      return { ...text(`Error: ${(err as Error).message}`), isError: true };
    }
  };
}

export const READ_ONLY = { readOnlyHint: true, openWorldHint: false };
export const WRITES = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
/** Asks a public service on the internet (OpenStreetMap, Open-Meteo). */
export const LOOKS_UP = { readOnlyHint: true, openWorldHint: true };
export const diveRef = z
  .union([z.number().int(), z.string()])
  .describe("The dive's number in the log (1 = the oldest; `seq` in list_dives) or its id.");

export async function find(ref: string | number) {
  return resolveDive(await store().list(), ref);
}

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");
