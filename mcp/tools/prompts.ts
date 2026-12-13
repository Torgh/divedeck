import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { SITE_SCOUT_REQUEST, SUMMARY_REQUEST, TRIP_PREP_REQUEST } from "../../lib/coach";
import { chronological } from "../../lib/record";
import { store } from "./common";

/** The prompts a client offers as commands: dive review, sort out, trip prep, site scout. */
export function registerPrompts(server: McpServer) {
  server.registerPrompt(
    "dive-review",
    {
      title: "Dive review",
      description: "Debrief of a dive (default: the latest one)",
      argsSchema: { dive: z.string().optional().describe("The dive's number in the log or its id (default: the latest)") },
    },
    async ({ dive }) => {
      const log = chronological(await store().list());
      const target = dive?.trim() || (log.length ? String(log.length) : "");
      const request = target
        ? `${SUMMARY_REQUEST.replace("{dive}", `#${target}`)}\n\nUse the divedeck tools (get_dive_analysis, get_dive_profile, list_dives, get_progress_trend), then save the review with save_dive_summary.`
        : "My dive log is empty. Help me import my UDDF files with the import_uddf tool, or migrate my old log with migrate_from_python.";
      return { messages: [{ role: "user", content: { type: "text", text: request } }] };
    },
  );

  server.registerPrompt(
    "sort-out",
    { title: "Fill in what's missing", description: "Go through what the dive log is still missing and fill it in together" },
    () => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: "Look at my dive log with get_overview. Go through what is still missing, one dive at a time: ask me for the tank size, gas, site or buddy, save each answer with update_dive, and tell me what it changed (for example the gas consumption). Offer a review for dives that have none.",
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "trip-prep",
    {
      title: "Prepare for a trip",
      description: "Get ready for the dives of a TripDeck trip, from your own dive log",
      argsSchema: { trip: z.string().optional().describe("The trip's name or id in TripDeck (default: the next trip with dives)") },
    },
    ({ trip }) => ({
      messages: [
        {
          role: "user",
          content: { type: "text", text: TRIP_PREP_REQUEST.replace("{trip}", trip?.trim() ? `"${trip.trim()}"` : "(the next one with dives)") },
        },
      ],
    }),
  );

  server.registerPrompt(
    "site-scout",
    {
      title: "Choose dive sites",
      description: "Dive sites around your trip's dive shop: you choose, then each chosen one is researched",
      argsSchema: { trip: z.string().optional().describe("The trip's name or id in TripDeck (default: the next trip)") },
    },
    ({ trip }) => ({
      messages: [
        {
          role: "user",
          content: { type: "text", text: SITE_SCOUT_REQUEST.replace("{trip}", trip?.trim() ? `"${trip.trim()}"` : "(the next one)") },
        },
      ],
    }),
  );
}
