import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CERT_LEVEL_IDS, type CertLevel } from "../../lib/certs";
import { z } from "zod";
import { camelKeys, DESCRIPTIONS, kitAnswer, weightingAnswer, weightingInput, snakeKeys } from "../../lib/coach";
import { parseKitChange } from "../../lib/kitSchema";
import type { RentalTank } from "../../lib/weighting";
import { isoDate, store, kits, tool, READ_ONLY, WRITES } from "./common";

/** The diver's kit: body, gear, sets and the lead estimate. */
export function registerKitTools(server: McpServer) {
  server.registerTool(
    "get_kit",
    { title: "The diver's kit", description: DESCRIPTIONS.get_kit, inputSchema: {}, annotations: READ_ONLY },
    tool(async () => {
      const [kit, records] = await Promise.all([kits().get(), store().list()]);
      return kitAnswer(kit, records);
    }),
  );

  server.registerTool(
    "estimate_weighting",
    { title: "Estimate the lead", description: DESCRIPTIONS.estimate_weighting, inputSchema: weightingInput, annotations: READ_ONLY },
    tool(async (args: { gear_set?: string; water?: "fresh" | "brackish" | "salt"; site?: string; density?: number; rental_tank?: RentalTank }) => {
      const [kit, records] = await Promise.all([kits().get(), store().list()]);
      return weightingAnswer(kit, records, { gearSet: args.gear_set, water: args.water, site: args.site, density: args.density, rentalTank: args.rental_tank });
    }),
  );

  const nullableNumber = (what: string) => z.number().nullable().optional().describe(what);
  server.registerTool(
    "update_kit",
    {
      title: "Change the diver's kit",
      description: DESCRIPTIONS.update_kit,
      inputSchema: {
        diver: z
          .object({
            mass_kg: nullableNumber("Body mass, kg."),
            height_cm: nullableNumber("Height, cm."),
            body_fat_percent: nullableNumber("Body fat, %."),
            name: z.string().max(100).nullable().optional().describe("The diver's name, for the logbook."),
            suit_size: z.string().max(20).nullable().optional().describe("Sizes for renting at a dive centre: the suit (M, ML…)."),
            bcd_size: z.string().max(20).nullable().optional(),
            shoe_size: z.string().max(20).nullable().optional().describe("Boots, e.g. 43."),
            fin_size: z.string().max(20).nullable().optional(),
            dives_before: z.number().int().min(0).nullable().optional().describe("Dives logged before DiveDeck (paper logbook, another app)."),
          })
          .optional(),
        items: z
          .array(
            z.object({
              id: z.string().optional().describe("To change an item; leave out to add one (or to change it by its name)."),
              name: z.string().optional(),
              kind: z.enum(["suit", "hood", "gloves", "boots", "bcd", "regulator", "tank", "fins", "computer", "light", "camera", "other"]).optional(),
              brand: z.string().nullable().optional(),
              notes: z.string().nullable().optional(),
              buoyancy_kg: nullableNumber("In the water: + floats, − sinks (maker's figure or weighed)."),
              weight_kg: nullableNumber("On land, kg (not its buoyancy)."),
              suit_type: z.enum(["wetsuit", "semidry", "drysuit"]).nullable().optional(),
              thickness_mm: nullableNumber("Neoprene thickness, mm (a suit's torso)."),
              thickness_limbs_mm: nullableNumber("A suit's arms and legs, when thinner (3/2 mm: 2)."),
              undergarment: z.string().nullable().optional().describe("Under a drysuit."),
              size: z.string().nullable().optional(),
              age_years: nullableNumber("How old the neoprene is (old neoprene floats less)."),
              material: z.enum(["steel", "aluminium", "carbon"]).nullable().optional(),
              volume_l: nullableNumber("Tank water volume, L."),
              working_pressure_bar: nullableNumber("Tank working pressure, bar."),
              empty_buoyancy_kg: nullableNumber("Empty tank with valve, from the maker's sheet."),
              plate: z.enum(["steel", "aluminium", "none"]).nullable().optional(),
              last_service: isoDate.nullable().optional().describe("The last service, YYYY-MM-DD."),
              service_months: z.number().int().min(1).max(120).nullable().optional().describe("How often it is serviced, in months (regulators and BCDs: 12)."),
              rented: z.boolean().nullable().optional().describe("Rented at the dive centre, not taken along."),
            }),
          )
          .optional(),
        sets: z
          .array(
            z.object({
              id: z.string().optional(),
              name: z.string().optional(),
              items: z.array(z.string()).optional().describe("Gear by id or name; replaces the set's list."),
              ballast_kg: nullableNumber("The lead usually carried with this set, kg."),
              water: z.enum(["fresh", "brackish", "salt"]).nullable().optional(),
              notes: z.string().nullable().optional(),
              for_new_dives: z.literal(true).nullable().optional().describe("New dives get this set and its tank's volume; null stops it. One set at most."),
            }),
          )
          .optional(),
        sites: z
          .array(z.object({ name: z.string(), water: z.enum(["fresh", "brackish", "salt"]).nullable(), density: nullableNumber("kg/L, e.g. 1.03 for the Red Sea.") }))
          .optional(),
        site_positions: z
          .array(z.object({ name: z.string().describe("The site's name as in the log."), lat: z.number().min(-90).max(90).nullable().describe("null removes it."), lng: z.number().min(-180).max(180).nullable().optional() }))
          .optional()
          .describe("Where the log's dive sites are, for the map of the diver's sites. Research them (the dive centre's site page, OpenStreetMap); never guess."),
        remove: z.object({ items: z.array(z.string()).optional(), sets: z.array(z.string()).optional() }).optional(),
        certs: z
          .array(
            z.object({
              id: z.string().optional().describe("Keep a saved card's id when sending it back."),
              level: z.enum(CERT_LEVEL_IDS as [CertLevel, ...CertLevel[]]),
              agency: z.string().optional(),
              number: z.string().optional(),
              date: isoDate.optional(),
              max_depth_m: z.number().optional().describe("Only when the card allows another depth than the level's usual one."),
              name: z.string().optional().describe("For other or a speciality: its name."),
            }),
          )
          .optional()
          .describe("The whole list of certification cards (replaces the saved one): send the saved ones too."),
        wishes: z
          .array(
            z.object({
              id: z.string().optional().describe("Keep a saved wish's id when sending it back."),
              name: z.string().describe("The dive site."),
              location: z.string().optional(),
              lat: z.number().min(-90).max(90).optional(),
              lng: z.number().min(-180).max(180).optional(),
              max_depth_m: z.number().optional().describe("How deep the usual dive there goes."),
              min_dives: z.number().int().optional().describe("Logged dives the site or its centres ask for."),
              level: z.enum(CERT_LEVEL_IDS as [CertLevel, ...CertLevel[]]).optional().describe("The card they ask for."),
              notes: z.string().optional(),
              source: z.string().optional().describe("Where the requirements were read. Research them, never guess."),
              trip_id: z.string().optional().describe("Leave as saved: it is on its way to that TripDeck trip."),
            }),
          )
          .optional()
          .describe("The whole wish list of dive sites (replaces the saved one): send the saved ones too."),
        documents: z
          .array(
            z.object({
              id: z.string().optional(),
              kind: z.enum(["medical", "insurance", "nitroxCard", "other"]),
              name: z.string().optional().describe("The insurer, the doctor, the card's name."),
              number: z.string().optional().describe("Policy or card number."),
              phone: z.string().optional().describe("The insurer's emergency line."),
              expires: isoDate.optional(),
            }),
          )
          .optional()
          .describe("The whole list of documents (replaces the saved one): send the saved ones too."),
      },
      annotations: WRITES,
    },
    tool(async (args: Record<string, unknown>) => {
      const kit = await kits().update(parseKitChange(camelKeys(args)));
      return snakeKeys(kit);
    }),
  );
}
