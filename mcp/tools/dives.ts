import { type Drill, DRILLS, drillsToPractise } from "../../lib/drills";
import { kitReminders } from "../../lib/kitReminders";
import { divingYears, yearSummary } from "../../lib/yearSummary";
import { applyClockShift, clockFindings, MAX_SHIFT_MIN } from "../../lib/clockCheck";
import { localNow } from "../../lib/onTrip";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { DESCRIPTIONS, snakeKeys, diveAnalysis, diveGear, diveProfile, listDives, overview, progressTrend } from "../../lib/coach";
import { manualDive, refuseFuture } from "../../lib/manualDive";
import { siteCatalogue } from "../../lib/siteCatalogue";
import { renameSite } from "../../lib/server/siteRename";
import { linesLeftOut } from "../../lib/diveFile";
import { fillInManual } from "../../lib/diveDefaults";
import { fillInNewDives } from "../../lib/server/newDives";
import { fillConditions } from "../../lib/server/conditionsSource";
import { analyzeRecord, DIVE_TAGS, type DiveTag, parseGas, type Weighting, WEIGHTINGS } from "../../lib/record";
import { findSet, KitInputError } from "../../lib/kit";
import { migrateFromPython } from "../../lib/server/migrate";
import { pythonDbPath } from "../../lib/server/paths";
import { UddfParseError } from "../../lib/uddf";
import { store, kits, trips, tool, READ_ONLY, WRITES, diveRef, find } from "./common";

/** The dive log: listing, analysis, import, filling in what the computer did not record, migration. */
export function registerDiveTools(server: McpServer) {
  server.registerTool(
    "list_dives",
    { title: "List dives", description: DESCRIPTIONS.list_dives, annotations: READ_ONLY },
    tool(async () => listDives(await store().list())),
  );

  server.registerTool(
    "get_overview",
    { title: "Dive log overview", description: DESCRIPTIONS.get_overview, annotations: READ_ONLY },
    tool(async () => {
      const [records, kit] = await Promise.all([store().list(), kits().get()]);
      const today = new Date().toISOString().slice(0, 10);
      return overview(records, store().backend.location, kitReminders(kit, today), clockFindings(records, localNow()), drillsToPractise(records, today));
    }),
  );

  server.registerTool(
    "get_dive_analysis",
    { title: "Dive analysis", description: DESCRIPTIONS.get_dive_analysis, inputSchema: { dive_id: diveRef }, annotations: READ_ONLY },
    tool(async ({ dive_id }: { dive_id: string | number }) => {
      const { record, seq } = await find(dive_id);
      return { ...diveAnalysis(record, seq), gear: diveGear(record, await kits().get()) };
    }),
  );

  server.registerTool(
    "get_dive_profile",
    {
      title: "Dive profile",
      description: DESCRIPTIONS.get_dive_profile,
      inputSchema: {
        dive_id: diveRef,
        interval_s: z.number().int().optional().describe("Seconds between returned points (minimum 10, default 30)."),
      },
      annotations: READ_ONLY,
    },
    tool(async ({ dive_id, interval_s }: { dive_id: string | number; interval_s?: number }) =>
      diveProfile((await find(dive_id)).record, interval_s ?? 30),
    ),
  );

  server.registerTool(
    "get_progress_trend",
    {
      title: "Progress trend",
      description: DESCRIPTIONS.get_progress_trend,
      inputSchema: { metric: z.string().describe("For example rmv_l_min, max_ascent_rate_m_min or score.") },
      annotations: READ_ONLY,
    },
    tool(async ({ metric }: { metric: string }) => progressTrend(await store().list(), metric)),
  );

  server.registerTool(
    "import_uddf",
    {
      title: "Import UDDF",
      description: DESCRIPTIONS.import_uddf,
      inputSchema: { path: z.string().min(1).describe("A .uddf file, or a folder with .uddf files.") },
      annotations: WRITES,
    },
    tool(async ({ path: target }: { path: string }) => {
      const resolved = path.resolve(target.replace(/^~(?=$|[\\/])/, process.env.HOME ?? process.env.USERPROFILE ?? "~"));
      const stat = await fs.stat(resolved).catch(() => undefined);
      if (!stat) throw new Error(`Not found: ${resolved}`);
      const files = stat.isDirectory()
        ? (await fs.readdir(resolved)).filter((n) => n.toLowerCase().endsWith(".uddf")).sort().map((n) => path.join(resolved, n))
        : [resolved];
      if (!files.length) return [{ file: resolved, error: "No .uddf files found" }];
      const results = [];
      const fillIn = await fillInNewDives(kits(), trips());
      for (const file of files) {
        try {
          const data = new Uint8Array(await fs.readFile(file));
          const r = await store().importFile(path.basename(file), data, { fillIn });
          const leftOut = linesLeftOut(data, file);
          results.push({ file, added: r.added.length, duplicates: r.duplicates.length, ...(leftOut.length ? { lines_left_out: leftOut } : {}) });
        } catch (err) {
          if (!(err instanceof UddfParseError) && !(err as NodeJS.ErrnoException).code) throw err;
          results.push({ file, error: (err as Error).message });
        }
      }
      return results;
    }),
  );

  server.registerTool(
    "save_dive_summary",
    {
      title: "Save dive review",
      description: DESCRIPTIONS.save_dive_summary,
      inputSchema: { dive_id: diveRef, summary_markdown: z.string().min(1) },
      annotations: WRITES,
    },
    tool(async ({ dive_id, summary_markdown }: { dive_id: string | number; summary_markdown: string }) => {
      const { record, seq } = await find(dive_id);
      await store().saveReview(record.id, summary_markdown);
      return { saved: true, dive_id: record.id, seq };
    }),
  );

  const optionalText = (what: string) => z.string().max(2000).nullable().optional().describe(`${what}. "" or null removes it.`);

  server.registerTool(
    "update_dive",
    {
      title: "Fill in dive details",
      description: DESCRIPTIONS.update_dive,
      inputSchema: {
        dive_id: diveRef,
        site: optionalText("Dive site, e.g. Koparki or Blue Hole"),
        location: optionalText("Region or country"),
        buddy: optionalText("Buddy's name"),
        notes: optionalText("The diver's notes"),
        tank_volume_l: z.number().positive().max(100).nullable().optional().describe("Water volume of the main tank in litres, e.g. 12, or 24 for twin 12s. null removes it."),
        gas: z.string().max(40).nullable().optional().describe('Gas in the main tank: "air", "EAN32", "Tx 18/45"… null removes it.'),
        gear_set: z.string().max(100).nullable().optional().describe("The gear set dived with, by id or name (get_kit lists them). null removes it."),
        ballast_kg: z.number().min(0).max(40).nullable().optional().describe("The lead actually carried, kg. null removes it."),
        water: z.enum(["fresh", "brackish", "salt"]).nullable().optional().describe("Only when it differs from the site's water (set that with update_kit). null removes it."),
        weighting: z.enum(WEIGHTINGS).nullable().optional().describe("How the weighting felt at the safety stop with a nearly empty tank: veryLight / veryHeavy when clearly off (about 3 kg), light / heavy when a bit (about 1.5 kg), ok."),
        ignore_for_weighting: z.boolean().nullable().optional().describe("true: the dive no longer corrects the lead estimate (an odd dive: borrowed kit, a floating camera, badly overweighted on purpose); false or null counts it again."),
        leave_out: z.boolean().nullable().optional().describe("true leaves the dive out of the trends and progress (a course, a pool session, borrowed kit); false or null counts it again."),
        felt_temp: z.enum(["cold", "ok", "warm"]).nullable().optional().describe("How warm the diver was in the suit worn."),
        visibility_m: z.number().min(0).max(100).nullable().optional(),
        current: z.enum(["none", "light", "strong"]).nullable().optional(),
        ears: z.boolean().nullable().optional().describe("true: trouble equalising or ear pain."),
        seasick: z.boolean().nullable().optional(),
        tags: z.array(z.enum(DIVE_TAGS)).nullable().optional().describe("The kind of dive; replaces the list ([] or null clears it)."),
        drills: z.array(z.enum(DRILLS)).nullable().optional().describe("Skills practised on the dive (SMB, hovering, mask clear, regulator recovery, air sharing, navigation, CESA); replaces the list."),
        site_stars: z.number().int().min(1).max(5).nullable().optional().describe("The diver's rating of the site, 1–5."),
        centre: z.string().max(2000).nullable().optional().describe("The dive centre it was dived with."),
        would_return: z.enum(["yes", "no"]).nullable().optional().describe("Would the diver dive the site (with that centre) again."),
        marine_life: z.array(z.string().max(100)).max(100).nullable().optional().describe("What the diver saw, by common name (\"green turtle\", \"nudibranch\"); replaces the list."),
        photos: z
          .array(z.object({ url: z.string().url().regex(/^https:\/\//).describe("A link to a photo, video or album (https)."), caption: z.string().max(200).optional() }))
          .max(50)
          .nullable()
          .optional()
          .describe("Links to the dive's photos; replaces the list. The files stay where they are."),
      },
      annotations: WRITES,
    },
    tool(async (args: {
      dive_id: string | number;
      site?: string | null;
      location?: string | null;
      buddy?: string | null;
      notes?: string | null;
      tank_volume_l?: number | null;
      gas?: string | null;
      gear_set?: string | null;
      ballast_kg?: number | null;
      water?: "fresh" | "brackish" | "salt" | null;
      weighting?: Weighting | null;
      ignore_for_weighting?: boolean | null;
      leave_out?: boolean | null;
      felt_temp?: "cold" | "ok" | "warm" | null;
      visibility_m?: number | null;
      current?: "none" | "light" | "strong" | null;
      ears?: boolean | null;
      seasick?: boolean | null;
      tags?: DiveTag[] | null;
      drills?: Drill[] | null;
      site_stars?: number | null;
      centre?: string | null;
      would_return?: "yes" | "no" | null;
      marine_life?: string[] | null;
      photos?: { url: string; caption?: string }[] | null;
    }) => {
      const { record, seq } = await find(args.dive_id);
      const kit = await kits().get();
      let gearSetId: string | null | undefined = args.gear_set === undefined ? undefined : null;
      if (args.gear_set) {
        const set = findSet(kit, args.gear_set);
        if (!set) throw new KitInputError(`No gear set "${args.gear_set}". Sets: ${kit.sets.map((s) => s.name).join(", ") || "none yet (add one with update_kit)"}.`);
        gearSetId = set.id;
      }
      let gas: { o2: number; he: number } | null | undefined = args.gas === undefined ? undefined : null;
      if (args.gas) {
        gas = parseGas(args.gas);
        if (!gas) throw new Error(`Can't read the gas "${args.gas}". Write it like air, EAN32, oxygen or Tx 18/45.`);
      }
      const updated = await store().updateDetails(record.id, {
        site: args.site,
        location: args.location,
        buddy: args.buddy,
        notes: args.notes,
        tankVolumeL: args.tank_volume_l,
        gas,
        gearSetId,
        ballastKg: args.ballast_kg,
        water: args.water,
        weighting: args.weighting,
        weightingIgnored: args.ignore_for_weighting,
        leaveOut: args.leave_out,
        feltTemp: args.felt_temp,
        visibilityM: args.visibility_m,
        current: args.current,
        ears: args.ears,
        seasick: args.seasick,
        tags: args.tags,
        drills: args.drills,
        siteStars: args.site_stars,
        centre: args.centre,
        wouldReturn: args.would_return,
        marineLife: args.marine_life,
        photos: args.photos,
      });
      const { metrics, findings } = analyzeRecord(updated);
      return {
        updated: true,
        dive_id: updated.id,
        seq,
        details: updated.details,
        metrics: {
          gas_used_l: metrics.gasUsedL,
          rmv_l_min: metrics.rmvLMin,
          gases: metrics.gases,
          max_ppo2: metrics.maxPpo2,
          cns_percent: metrics.cnsPercent,
          score: metrics.score,
        },
        finding_titles: findings.map((f) => f.title),
        gear: diveGear(updated, kit),
      };
    }),
  );

  server.registerTool(
    "get_dive_conditions",
    {
      title: "Weather and sea during a dive",
      description: DESCRIPTIONS.get_dive_conditions,
      inputSchema: { dive: diveRef },
      annotations: { ...WRITES, openWorldHint: true },
    },
    tool(async ({ dive }: { dive: string | number }) => {
      const { record } = await find(dive);
      return snakeKeys(await fillConditions(record.id, new Date().toISOString().slice(0, 10), store(), trips()));
    }),
  );

  server.registerTool(
    "fix_dive_clock",
    {
      title: "Correct a dive's time",
      description: DESCRIPTIONS.fix_dive_clock,
      inputSchema: { dive_id: diveRef, shift_minutes: z.number().int().min(-MAX_SHIFT_MIN).max(MAX_SHIFT_MIN).describe("Minutes to move the start: positive later, negative earlier (-60 = an hour earlier).") },
      annotations: WRITES,
    },
    tool(async ({ dive_id, shift_minutes }: { dive_id: string | number; shift_minutes: number }) => {
      const { record } = await find(dive_id);
      const saved = await store().update(record.id, (r) => applyClockShift(r, shift_minutes));
      return { dive_id: saved.id, start: saved.dive.start, clock_shift_min: saved.details.clockShiftMin ?? 0 };
    }),
  );

  server.registerTool(
    "get_year_summary",
    {
      title: "A year of diving",
      description: DESCRIPTIONS.get_year_summary,
      inputSchema: { year: z.number().int().min(1950).max(2100).optional().describe("The year; the latest with dives when left out.") },
      annotations: READ_ONLY,
    },
    tool(async ({ year }: { year?: number }) => {
      const records = await store().list();
      const years = divingYears(records);
      return snakeKeys({ years, ...yearSummary(records, year ?? years[0] ?? new Date().getFullYear()) });
    }),
  );

  server.registerTool(
    "get_my_dive_sites",
    { title: "The diver's dive sites", description: DESCRIPTIONS.get_my_dive_sites, inputSchema: {}, annotations: READ_ONLY },
    tool(async () => {
      const [records, kit, plans] = await Promise.all([store().list(), kits().get(), trips().list()]);
      return siteCatalogue(records, kit, plans).map(({ mapUrl: _map, key: _key, ...site }) => site);
    }),
  );

  server.registerTool(
    "rename_dive_site",
    {
      title: "Rename or merge a dive site",
      description: DESCRIPTIONS.rename_dive_site,
      inputSchema: {
        from: z.array(z.string().max(200)).min(1).max(50).describe("The site's names now (one, or several to merge)."),
        to: z.string().min(1).max(200).describe("The name to keep."),
        location: z.string().max(200).optional().describe("Region or country, for every dive at the site."),
      },
      annotations: { ...WRITES, idempotentHint: true },
    },
    tool(async ({ from, to, location }: { from: string[]; to: string; location?: string }) => ({ changed_dives: await renameSite(from, to, location, store(), kits()) })),
  );

  server.registerTool(
    "add_dive",
    {
      title: "Log a dive by hand",
      description: DESCRIPTIONS.add_dive,
      inputSchema: {
        start: z.string().describe("Local date and time it started, YYYY-MM-DDTHH:MM."),
        max_depth_m: z.number().describe("Max depth, metres."),
        duration_min: z.number().describe("Dive time, minutes."),
        avg_depth_m: z.number().optional().describe("Average depth, metres, when known (gives a better gas consumption)."),
        tank_volume_l: z.number().positive().max(100).optional().describe("Tank volume, litres (24 for twin 12s)."),
        start_bar: z.number().min(0).max(400).optional(),
        end_bar: z.number().min(0).max(400).optional(),
        gas: z.string().max(40).optional().describe("air, EAN32, Tx 18/45…"),
        min_temp_c: z.number().optional().describe("Coldest water temperature, °C."),
        site: z.string().max(2000).optional(),
        location: z.string().max(2000).optional(),
        buddy: z.string().max(2000).optional(),
        notes: z.string().max(2000).optional(),
      },
      annotations: { ...WRITES, idempotentHint: false },
    },
    tool(async (args: {
      start: string;
      max_depth_m: number;
      duration_min: number;
      avg_depth_m?: number;
      tank_volume_l?: number;
      start_bar?: number;
      end_bar?: number;
      gas?: string;
      min_temp_c?: number;
      site?: string;
      location?: string;
      buddy?: string;
      notes?: string;
    }) => {
      const gas = args.gas?.trim() ? parseGas(args.gas) : undefined;
      if (gas === null) throw new Error(`Can't read the gas "${args.gas}". Write it like air, EAN32 or Tx 18/45.`);
      refuseFuture(args.start, new Date().toISOString());
      const [kit, plans] = await Promise.all([kits().get(), trips().list()]);
      const record = await store().addManual(
        fillInManual(manualDive(
          {
            start: args.start,
            maxDepthM: args.max_depth_m,
            durationMin: args.duration_min,
            avgDepthM: args.avg_depth_m,
            tankVolumeL: args.tank_volume_l,
            startBar: args.start_bar,
            endBar: args.end_bar,
            minTempC: args.min_temp_c,
            site: args.site,
            location: args.location,
            buddy: args.buddy,
            notes: args.notes,
            ...(gas ? { gas } : {}),
          },
          new Date().toISOString(),
        ), kit, plans),
      );
      const { metrics } = analyzeRecord(record);
      return { added: true, dive_id: record.id, gear_set_id: record.details.gearSetId ?? null, rmv_l_min: metrics.rmvLMin, note: "Logged by hand: no profile, so ascent and stops aren't analysed." };
    }),
  );

  server.registerTool(
    "migrate_from_python",
    {
      title: "Migrate the Python version's log",
      description: DESCRIPTIONS.migrate_from_python,
      inputSchema: { db_path: z.string().optional().describe("The Python version's dives.db (default: DIVEDECK_DB or ~/.ai-diving-monitor/dives.db).") },
      annotations: WRITES,
    },
    tool(async ({ db_path }: { db_path?: string }) => {
      const database = db_path?.trim() || pythonDbPath();
      if (!(await fs.stat(database).catch(() => undefined))) throw new Error(`No database at ${database}.`);
      const target = store();
      return { ...(await migrateFromPython(target, database)), stored_in: target.backend.location };
    }),
  );
}
