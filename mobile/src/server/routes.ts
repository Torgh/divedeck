import * as dives from "@/app/api/dives/route";
import * as today from "@/app/api/dives/today/route";
import * as bin from "@/app/api/dives/bin/route";
import * as binned from "@/app/api/dives/bin/[id]/route";
import * as dive from "@/app/api/dives/[id]/route";
import * as clock from "@/app/api/dives/[id]/clock/route";
import * as conditions from "@/app/api/dives/[id]/conditions/route";
import * as history from "@/app/api/dives/[id]/history/route";
import * as review from "@/app/api/dives/[id]/review/route";
import * as kit from "@/app/api/kit/route";
import * as logbook from "@/app/api/logbook/route";
import * as sites from "@/app/api/sites/route";
import * as forecast from "@/app/api/sites/forecast/route";
import * as rename from "@/app/api/sites/rename/route";
import * as trips from "@/app/api/trips/route";
import * as trip from "@/app/api/trips/[id]/route";
import * as tripCards from "@/app/api/trips/[id]/cards/route";
import * as tripDives from "@/app/api/trips/[id]/dives/route";
import * as tripGear from "@/app/api/trips/[id]/gear/route";
import * as packed from "@/app/api/trips/[id]/packed/route";
import * as plan from "@/app/api/trips/[id]/plan/route";
import * as ready from "@/app/api/trips/[id]/ready/route";
import * as tripSites from "@/app/api/trips/[id]/sites/route";
import * as siteSearch from "@/app/api/trips/[id]/sites/search/route";
import * as todos from "@/app/api/trips/[id]/todos/route";
import * as wish from "@/app/api/trips/[id]/wish/route";
import * as year from "@/app/api/year/route";

/**
 * The web app's own API handlers, run on the phone: the pages ask them as they ask DiveDeck on the PC.
 * Left out is what only a PC has (settings, storage, the AI companion, the files for the phone).
 * Fixed paths come before those with an id.
 */
const ROUTES: [string, object][] = [
  ["dives", dives],
  ["dives/today", today],
  ["dives/bin", bin],
  ["dives/bin/:id", binned],
  ["dives/:id", dive],
  ["dives/:id/clock", clock],
  ["dives/:id/conditions", conditions],
  ["dives/:id/history", history],
  ["dives/:id/review", review],
  ["kit", kit],
  ["logbook", logbook],
  ["sites", sites],
  ["sites/forecast", forecast],
  ["sites/rename", rename],
  ["trips", trips],
  ["trips/:id", trip],
  ["trips/:id/cards", tripCards],
  ["trips/:id/dives", tripDives],
  ["trips/:id/wish", wish],
  ["trips/:id/gear", tripGear],
  ["trips/:id/packed", packed],
  // From TripDeck's phone app, as a file (App.tsx).
  ["trips/:id/plan", plan],
  ["trips/:id/ready", ready],
  ["trips/:id/sites", tripSites],
  ["trips/:id/sites/search", siteSearch],
  ["trips/:id/todos", todos],
  ["year", year],
];

type Handler = (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;

const ORIGIN = "http://localhost";
const failed = (status: number, error: string) => new Response(JSON.stringify({ error }), { status, headers: { "content-type": "application/json" } });

export async function answer(path: string, init: RequestInit = {}): Promise<Response> {
  const url = new URL(path, ORIGIN);
  const parts = url.pathname.replace(/^\/api\//, "").split("/");
  const found = ROUTES.find(([pattern]) => {
    const p = pattern.split("/");
    return p.length === parts.length && p.every((x, i) => x === ":id" || x === parts[i]);
  });
  const method = init.method ?? "GET";
  const handler = (found?.[1] as Record<string, Handler> | undefined)?.[method];
  if (!found || !handler) return failed(404, `Not on the phone: ${method} ${url.pathname}`);
  const id = found[0].split("/").indexOf(":id");
  // Not a real Request: browsers leave out the Host and Origin headers the handlers check.
  const headers = new Map([["host", "localhost"], ["origin", ORIGIN], ["content-type", "application/json"]]);
  const req = { url: url.href, method, headers: { get: (name: string) => headers.get(name.toLowerCase()) ?? null }, json: async () => JSON.parse(String(init.body)) };
  return handler(req as unknown as Request, { params: Promise.resolve({ id: id < 0 ? "" : decodeURIComponent(parts[id]) }) });
}
