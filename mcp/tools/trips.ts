import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { cardState, isToCheck } from "../../lib/cardCheck";
import { pastLimit } from "../../lib/certs";
import type { TripEmergency } from "../../lib/beforeTrip";
import { tripReadiness } from "../../lib/server/tripReady";
import { daysSince, REFRESHER_DAYS } from "../../lib/progressPath";
import { findSet, type Water } from "../../lib/kit";
import { setTripGear } from "../../lib/trip";
import { z } from "zod";
import { DESCRIPTIONS, divePrep, resolveDive, snakeKeys, tripCardUrl, tripPlans } from "../../lib/coach";
import { isoDate, kits, READ_ONLY, store, tool, trips, WRITES } from "./common";

/** Trips from TripDeck: preparing the dive cards and saving the plans. */
export function registerTripTools(server: McpServer) {
  const gasText = z.string().max(40).describe('"air", "nitrox", "trimix" (as TripDeck has it) or the mix: "EAN32", "Tx 18/45".');

  server.registerTool(
    "prepare_dive",
    {
      title: "Prepare for a dive",
      description: DESCRIPTIONS.prepare_dive,
      inputSchema: {
        site: z.string().max(200).optional().describe("Dive site, e.g. Blue Hole."),
        location: z.string().max(200).optional().describe("Region or country."),
        max_depth_m: z.number().positive().max(200).optional().describe("Planned maximum depth in metres."),
        gas: gasText.optional(),
        dives: z.number().int().min(1).max(10).optional().describe("Dives in the outing, e.g. 2 for a two-tank boat trip."),
        tank_l: z.number().positive().max(50).optional().describe("The tank's volume in litres, when known (else the one in the diver's gear set, or their latest)."),
        start_bar: z.number().positive().max(350).optional().describe("The fill pressure, when known (else 200)."),
        date: isoDate.optional().describe("The day of the dive, YYYY-MM-DD (default: today)."),
      },
      annotations: READ_ONLY,
    },
    tool(async (args: { site?: string; location?: string; max_depth_m?: number; gas?: string; dives?: number; date?: string; tank_l?: number; start_bar?: number }) => {
      const kit = await kits().get();
      const prep = divePrep(await store().list(), {
        site: args.site,
        location: args.location,
        maxDepthM: args.max_depth_m,
        gas: args.gas,
        dives: args.dives,
        tankL: args.tank_l,
        startBar: args.start_bar,
        date: args.date,
      }, kit);
      const certs = kit.certs ?? [];
      const log = await store().list();
      const days = daysSince(log.length ? log[log.length - 1].dive.start : null, args.date ?? new Date().toISOString().slice(0, 10));
      const past = args.max_depth_m !== undefined ? pastLimit(args.max_depth_m, certs) : null;
      return {
        ...(prep as Record<string, unknown>),
        certification: past
          ? { past_limit: true, limit_m: past.maxDepthM, card: [past.cert.agency, past.cert.name ?? past.cert.level].filter(Boolean).join(" ") }
          : certs.length
            ? { past_limit: false }
            : { note: "No certification cards saved (update_kit certs): ask the diver what they are certified for." },
        ...(days !== null && days >= REFRESHER_DAYS
          ? { refresher: `${days} days since the last logged dive: recommend a refresher (pool or a shallow check-out dive with an instructor) before a deep or demanding dive.` }
          : {}),
      };
    }),
  );

  const tripCard = z.object({
    item_id: z.string().min(1).max(64).describe("The card's id in TripDeck."),
    title: z.string().max(200),
    day: z.number().int().min(1).optional().describe("Trip day, 1 = the first."),
    date: isoDate.optional(),
    start_time: z.string().regex(/^\d{2}:\d{2}$/).optional().describe("HH:MM"),
    site: z.string().max(200).optional(),
    center: z.string().max(200).optional().describe("Dive centre."),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    max_depth_m: z.number().positive().max(200).optional(),
    gas: gasText.optional(),
    dives: z.number().int().min(1).max(10).optional(),
    prep_markdown: z.string().max(20000).optional().describe('Your preparation for this dive. Omit to keep the saved one; "" removes it.'),
    verdict: z
      .enum(["ready", "check", ""])
      .optional()
      .describe('The verdict you also save on the TripDeck card: ready, or check when something is still to sort out. Omit to keep the saved one; "" removes it.'),
    verdict_summary: z.string().max(300).optional().describe("The verdict in one line, as on the TripDeck card."),
    logged_dives: z
      .array(z.union([z.number().int(), z.string()]))
      .max(20)
      .optional()
      .describe("Logged dives this card turned into (numbers or ids). Omit to keep the saved links."),
    site_id: z
      .string()
      .max(80)
      .optional()
      .describe('The proposed site this card dives (an id from propose_dive_sites), when its title doesn\'t name it; "none" for no site. Omit to keep; "" goes back to matching by name.'),
  });

  server.registerTool(
    "save_trip_plan",
    {
      title: "Save trip preparation",
      description: DESCRIPTIONS.save_trip_plan,
      inputSchema: {
        trip_id: z.string().min(1).max(64).describe("The trip's id in TripDeck."),
        trip_name: z.string().min(1).max(200),
        destination: z.string().max(200).optional(),
        start_date: isoDate.optional(),
        end_date: isoDate.optional(),
        summary_markdown: z.string().max(20000).optional().describe('Notes for the whole trip. Omit to keep the saved ones; "" removes them.'),
        flights: z
          .array(
            z.object({
              date: isoDate,
              time: z.string().regex(/^\d{2}:\d{2}$/).optional().describe("Departure, HH:MM local time, as on the ticket."),
              from: z.string().max(100).optional(),
              to: z.string().max(100).optional(),
            }),
          )
          .max(20)
          .optional()
          .describe("The trip's flights from TripDeck (its transport cards). Omit to keep the saved ones; [] removes them."),
        todos: z
          .array(
            z.object({
              text: z.string().min(1).max(300).describe("One line: what to sort out, e.g. Ask Big Blue which tanks they give."),
              item_id: z.string().max(64).optional().describe("The dive card it is about."),
            }),
          )
          .max(40)
          .optional()
          .describe("What is still to sort out before the dives. Replaces your earlier list (a to-do with the same text stays ticked off); the diver's own stay. Omit to keep; [] removes yours."),
        gear_set: z.string().max(100).optional().describe('The gear set the diver takes on the trip, by id or name (get_kit). Omit to keep the saved one; "" goes back to the usual set.'),
        water: z.enum(["fresh", "brackish", "salt", ""]).optional().describe('The water dived there: the lead in the plan goes by it. Omit to keep; "" removes it.'),
        dives: z.array(tripCard).max(100).describe("Every dive card of the trip."),
      },
      annotations: WRITES,
    },
    tool(async (args: {
      trip_id: string;
      trip_name: string;
      destination?: string;
      start_date?: string;
      end_date?: string;
      summary_markdown?: string;
      flights?: { date: string; time?: string; from?: string; to?: string }[];
      todos?: { text: string; item_id?: string }[];
      gear_set?: string;
      water?: Water | "";
      dives: z.infer<typeof tripCard>[];
    }) => {
      const records = await store().list();
      const target = trips();
      const set = args.gear_set ? findSet(await kits().get(), args.gear_set) : undefined;
      if (args.gear_set && !set) throw new Error(`No gear set "${args.gear_set}". get_kit lists them.`);
      let plan = await target.save({
        id: args.trip_id,
        name: args.trip_name,
        destination: args.destination,
        startDate: args.start_date,
        endDate: args.end_date,
        summaryMarkdown: args.summary_markdown,
        flights: args.flights,
        todos: args.todos?.map((t) => ({ text: t.text, itemId: t.item_id })),
        dives: args.dives.map((c) => ({
          itemId: c.item_id,
          title: c.title,
          day: c.day,
          date: c.date,
          startTime: c.start_time,
          site: c.site,
          center: c.center,
          lat: c.lat,
          lng: c.lng,
          maxDepthM: c.max_depth_m,
          gas: c.gas,
          dives: c.dives,
          prepMarkdown: c.prep_markdown,
          verdict: c.verdict,
          verdictSummary: c.verdict_summary,
          loggedDiveIds: c.logged_dives?.map((ref) => resolveDive(records, ref).record.id),
          siteId: c.site_id,
        })),
      });
      if (args.gear_set !== undefined || args.water !== undefined) {
        plan = await target.update(plan.id, (p) => setTripGear(p, { gearSetId: args.gear_set === undefined ? undefined : (set?.id ?? null), water: args.water === "" ? null : args.water }));
      }
      return {
        saved: true,
        trip_id: plan.id,
        dive_cards: plan.dives.length,
        prepared: plan.dives.filter((d) => d.prep).length,
        to_check: plan.dives.filter((d) => isToCheck(cardState(d))).map((d) => d.itemId),
        without_prep: plan.dives.filter((d) => !d.prep).map((d) => d.itemId),
        open_todos: (plan.todos ?? []).filter((t) => !t.done).map((t) => t.text),
        // For TripDeck's save_dive_prep: where each card's preparation opens.
        urls: Object.fromEntries(plan.dives.map((d) => [d.itemId, tripCardUrl(plan.id, d.itemId)])),
        stored_in: target.backend.location,
      };
    }),
  );

  server.registerTool(
    "save_trip_emergency",
    {
      title: "Save a trip's emergency card",
      description: DESCRIPTIONS.save_trip_emergency,
      inputSchema: {
        trip_id: z.string().min(1).max(64),
        chamber: z.string().max(300).optional().describe("The nearest hyperbaric chamber: name and place."),
        chamber_phone: z.string().max(40).optional(),
        dan_phone: z.string().max(40).optional().describe("DAN's (or the insurer's) emergency line for the region."),
        local_emergency: z.string().max(40).optional(),
        hospital: z.string().max(300).optional(),
        notes: z.string().max(2000).optional(),
        source: z.string().max(500).describe("Where it was found (URLs)."),
      },
      annotations: WRITES,
    },
    tool(async (args: { trip_id: string; chamber?: string; chamber_phone?: string; dan_phone?: string; local_emergency?: string; hospital?: string; notes?: string; source: string }) => {
      const emergency: TripEmergency = { savedAt: new Date().toISOString(), source: args.source };
      const fields = { chamber: args.chamber, chamberPhone: args.chamber_phone, danPhone: args.dan_phone, localEmergency: args.local_emergency, hospital: args.hospital, notes: args.notes };
      for (const [k, v] of Object.entries(fields)) if (v?.trim()) (emergency as unknown as Record<string, string>)[k] = v.trim();
      const plan = await trips().update(args.trip_id, (p) => {
        p.emergency = emergency;
      });
      return { saved: true, trip: plan.name };
    }),
  );

  server.registerTool(
    "trip_readiness",
    {
      title: "Ready for a trip?",
      description: DESCRIPTIONS.trip_readiness,
      inputSchema: { trip_id: z.string().min(1).max(64), water_temp_c: z.number().min(-2).max(39).optional().describe("The water at the destination, °C (from get_site_conditions or the season).") },
      annotations: READ_ONLY,
    },
    tool(async ({ trip_id, water_temp_c }: { trip_id: string; water_temp_c?: number }) => {
      const ready = await tripReadiness(trip_id, water_temp_c ?? null);
      if (!ready) throw new Error(`No saved trip with id ${trip_id}. Save it with save_trip_plan first.`);
      return snakeKeys(ready);
    }),
  );

  server.registerTool(
    "get_trip_plans",
    {
      title: "Saved trips",
      description: DESCRIPTIONS.get_trip_plans,
      inputSchema: { trip_id: z.string().max(64).optional().describe("A trip's id, for its cards in full.") },
      annotations: READ_ONLY,
    },
    tool(async ({ trip_id }: { trip_id?: string }) => tripPlans(await trips().list(), await store().list(), trip_id?.trim() || undefined)),
  );
}
