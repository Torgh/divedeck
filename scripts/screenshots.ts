/**
 * The README's and the wiki's screenshots, from fictional data only: the sample dives in examples/ with a made-up
 * diver, kit and trip, in a data folder of their own. Your own log is never read.
 *
 *   bun run screenshots
 *
 * Builds the demo log in .screenshots/ (or DIVEDECK_DEMO_HOME), starts the web app on it on port 3105,
 * takes the pages with headless Chrome or Edge (CHROME to choose the browser) and writes
 * docs/screenshots/*.png; then the phone app (Vite, port 5183) with that log's export. `--seed-only` stops after the demo log, `--shots-only` takes the pages of the
 * demo log already there, `--keep` leaves the app running (a later run uses it).
 */

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const HOME = path.resolve(process.env.DIVEDECK_DEMO_HOME ?? path.join(ROOT, ".screenshots"));
const OUT = path.join(ROOT, "docs", "screenshots");
const PORT = 3105;
const BASE = `http://localhost:${PORT}`;
const PHONE_PORT = 5183;
const PHONE_BASE = `http://127.0.0.1:${PHONE_PORT}`;
const MARK = ".divedeck-demo";
const args = new Set(process.argv.slice(2));

/** Only a folder made by this script (or a new one) is wiped: never a real log. */
function freshHome() {
  if (existsSync(HOME) && readdirSync(HOME).length && !existsSync(path.join(HOME, MARK)))
    throw new Error(`${HOME} isn't a demo folder made by this script: refusing to touch it.`);
  rmSync(HOME, { recursive: true, force: true });
  mkdirSync(HOME, { recursive: true });
  writeFileSync(path.join(HOME, MARK), "Fictional data for the README's screenshots (scripts/screenshots.ts).\n");
}

async function seed() {
  freshHome();
  // The stores read the data folder when they run, so this points them at the demo log.
  process.env.DIVEDECK_HOME = HOME;
  process.env.DIVEDECK_SECRET_STORE = "off";
  const { DiveStore } = await import("../lib/server/diveStore");
  const { KitStore } = await import("../lib/server/kitStore");
  const { TripStore } = await import("../lib/server/tripStore");
  const dives = new DiveStore();
  for (const name of ["spring-2026.uddf", "summer-2026.uddf"]) await dives.importFile(name, new Uint8Array(readFileSync(path.join(ROOT, "examples", name))));

  await new KitStore().update({
    diver: { massKg: 78, heightCm: 180, bodyFatPercent: 18, name: "Alex Diver", divesBefore: 12 },
    items: [
      { name: "Wetsuit 7 mm", kind: "suit", suitType: "wetsuit", thicknessMm: 7, ageYears: 2 },
      { name: "Hood 5 mm", kind: "hood", thicknessMm: 5 },
      { name: "Shorty 3 mm", kind: "suit", suitType: "wetsuit", thicknessMm: 3 },
      { name: "Steel 12 L", kind: "tank", material: "steel", volumeL: 12, emptyBuoyancyKg: -1.4 },
      { name: "Wing, steel plate", kind: "bcd", plate: "steel" },
      { name: "Regulator set", kind: "regulator", lastService: "2026-01-20", serviceMonths: 12 },
      { name: "Fins", kind: "fins", buoyancyKg: -0.6 },
      { name: "Dive computer", kind: "computer" },
      { name: "Torch", kind: "light", buoyancyKg: -0.2 },
    ],
    sets: [
      { name: "Lake 7 mm", items: ["Wetsuit 7 mm", "Hood 5 mm", "Steel 12 L", "Wing, steel plate", "Regulator set", "Fins", "Dive computer", "Torch"], ballastKg: 4, water: "fresh", forNewDives: true },
      { name: "Warm water 3 mm", items: ["Shorty 3 mm", "Steel 12 L", "Wing, steel plate", "Regulator set", "Fins", "Dive computer"], ballastKg: 2, water: "salt" },
    ],
    sites: [
      { name: "Koparki", water: "fresh" },
      { name: "Zakrzówek", water: "fresh" },
      { name: "Hańcza", water: "fresh" },
      { name: "Dahab Canyon", water: "salt" },
      { name: "Blue Hole Arch", water: "salt" },
    ],
    sitePositions: [
      { name: "Koparki", lat: 52.3, lng: 20.86 },
      { name: "Zakrzówek", lat: 50.037, lng: 19.913 },
      { name: "Hańcza", lat: 54.265, lng: 22.81 },
      { name: "Dahab Canyon", lat: 28.556, lng: 34.522 },
      { name: "Blue Hole Arch", lat: 28.572, lng: 34.537 },
    ],
    certs: [
      { level: "ow", agency: "PADI", number: "DEMO-0001", date: "2024-06-15", maxDepthM: 18 },
      { level: "aow", agency: "PADI", number: "DEMO-0002", date: "2025-05-10", maxDepthM: 30 },
      { level: "nitrox", agency: "PADI", number: "DEMO-0003", date: "2025-05-11" },
    ],
  });

  // What the diver filled in: the set, the lead and how it felt, how it went.
  const log = (await dives.list()).sort((a, b) => (a.dive.start ?? "").localeCompare(b.dive.start ?? ""));
  const warm = new Set(["Dahab Canyon", "Blue Hole Arch"]);
  const feel = ["heavy", "ok", "ok", "light", "ok", "ok", "veryHeavy", "ok", "ok"] as const;
  for (const [i, r] of log.entries()) {
    const site = r.dive.site ?? "";
    const salt = warm.has(site);
    await dives.updateDetails(r.id, {
      gearSetId: salt ? "warm-water-3-mm" : "lake-7-mm",
      ballastKg: salt ? (i % 2 ? 2 : 3) : i < 3 ? 6 : 4,
      weighting: feel[i % feel.length],
      buddy: i % 3 ? "Sam" : "Kim",
      feltTemp: salt ? "warm" : i % 4 === 0 ? "cold" : "ok",
      visibilityM: salt ? 25 : 6 + i,
      current: salt ? "light" : "none",
      tags: salt ? ["boat", "reef"] : ["shore"],
      siteStars: salt ? 5 : 4,
      ...(salt ? { marineLife: ["napoleon wrasse", "lionfish", "green turtle"], centre: "Blue Fin Divers" } : {}),
    });
  }
  // A debrief on every dive, written from its numbers, as the companion would save it.
  const { analyzeRecord } = await import("../lib/record");
  for (const r of await dives.list()) {
    const m = analyzeRecord(r).metrics;
    const site = r.details.site ?? r.dive.site ?? "the site";
    await dives.saveReview(
      r.id,
      [
        "## Dive summary",
        `${site}: ${m.maxDepthM} m for ${Math.round(m.durationMin)} min on ${m.gases.join(", ") || "air"}, score ${m.score}.`,
        "",
        "## What went well",
        `- Peak ascent ${m.maxAscentRateMMin} m/min${m.safetyStopS ? `, and ${Math.round(m.safetyStopS / 60)} min at the safety stop` : ""}.`,
        "",
        "## What to watch",
        m.rmvLMin !== null ? `- Gas use ${m.rmvLMin} L/min at the surface: compare it with your next dive at this depth.` : "- No tank pressure recorded: gas use can't be worked out.",
        "",
        "## Focus for your next dive",
        "Take the last 3 m slowly: a full minute from 3 m to the surface.",
      ].join("\n"),
    );
  }

  await new TripStore().save({
    id: "red-sea-2027",
    name: "Red Sea 2027",
    destination: "Marsa Alam, Egypt",
    startDate: "2027-02-20",
    endDate: "2027-02-27",
    summaryMarkdown: "Practise buoyancy with the 3 mm shorty before the trip: it takes about 2 kg less lead than your lake set.",
    flights: [
      { date: "2027-02-20", time: "06:40", from: "WAW", to: "RMF" },
      { date: "2027-02-27", time: "18:10", from: "RMF", to: "WAW" },
    ],
    todos: [{ text: "Ask the centre for a 12 L steel tank", itemId: "c1" }, { text: "Renew the dive insurance" }],
    dives: [
      { itemId: "c1", title: "Check dive", day: 2, date: "2027-02-21", startTime: "09:00", site: "Marsa Shouna", maxDepthM: 12, gas: "air", prepMarkdown: "An easy house reef: check your lead with the 3 mm suit.", verdict: "ready", verdictSummary: "Easy reef, lead check first" },
      { itemId: "c2", title: "Elphinstone", day: 3, date: "2027-02-22", startTime: "08:00", site: "Elphinstone", maxDepthM: 30, gas: "EAN32", prepMarkdown: "Drift along the wall; plan the turn at 120 bar.", verdict: "check", verdictSummary: "Current: practise the SMB" },
      { itemId: "c3", title: "Abu Dabab", day: 4, date: "2027-02-23", startTime: "09:30", site: "Abu Dabab", maxDepthM: 18, gas: "air", prepMarkdown: "Turtles and seagrass: stay off the bottom.", verdict: "ready", verdictSummary: "Shallow and easy" },
      { itemId: "c4", title: "Shaab Samadai", day: 6, date: "2027-02-25", startTime: "09:00", site: "Shaab Samadai", maxDepthM: 15, gas: "air", verdict: "ready", verdictSummary: "Dolphin house, a gentle dive" },
    ],
  });
  // And one planned here, without TripDeck.
  await new TripStore().saveOwn({
    name: "Hańcza in May",
    destination: "Suwałki, Poland",
    startDate: "2027-05-14",
    endDate: "2027-05-16",
    dives: [
      { site: "Hańcza", date: "2027-05-15", startTime: "10:00", center: "Lake base", maxDepthM: 28, gas: "EAN32" },
      { site: "Hańcza", date: "2027-05-16", startTime: "09:30", center: "Lake base", maxDepthM: 20, gas: "EAN32" },
    ],
  });
  console.log(`Demo log in ${HOME}: ${log.length} dives, a kit and a trip.`);
}

/** Headless Chrome, or Edge on Windows. */
function browser(): string {
  const found = [
    process.env.CHROME,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].find((p) => p && existsSync(p));
  if (!found) throw new Error("No Chrome or Edge found: set CHROME to the browser's path.");
  return found;
}

async function waitFor(url: string, ms = 120_000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`${url} didn't answer.`);
}

interface Shot {
  file: string;
  url: string;
  size: [number, number];
  scale?: number;
  dark?: boolean;
  /** The text of a button to press first. */
  press?: string;
}

/** The phone app's own screens: the export is imported first. */
const PHONE_SHOTS: Shot[] = [
  { file: "phone-dive.png", url: "/dives/{latest}#went", size: [390, 844], scale: 2 },
  { file: "phone-trip.png", url: "/trips/red-sea-2027", size: [390, 844], scale: 2 },
  { file: "phone.png", url: "/", size: [390, 844], scale: 2 },
  { file: "phone-dark.png", url: "/plan", size: [390, 844], scale: 2, dark: true },
];

/** The pages, and the size each is taken at. */
async function shots(): Promise<Shot[]> {
  const res = await fetch(`${BASE}/api/dives`);
  const log = (await res.json()) as { dives: { id: string; maxDepthM: number }[] };
  // The deepest dive: the trimix one with its gas switches, the richest profile.
  const deep = log.dives.reduce((a, b) => (b.maxDepthM > a.maxDepthM ? b : a));
  const latest = log.dives[log.dives.length - 1];
  const { trips } = (await (await fetch(`${BASE}/api/trips`)).json()) as { trips: { id: string; name: string }[] };
  const own = trips.find((t) => t.name.startsWith("Hańcza"));
  return [
    // Low enough for the top of the README, and cut between two cards.
    { file: "dashboard.png", url: "/", size: [1280, 760] },
    { file: "dive.png", url: `/dives/${deep.id}`, size: [1280, 1700] },
    { file: "how-it-went.png", url: `/dives/${latest.id}#went`, size: [1280, 1350] },
    { file: "dive-log.png", url: "/dives", size: [1280, 1000] },
    { file: "gear.png", url: "/gear", size: [1280, 1500] },
    { file: "sites.png", url: "/sites", size: [1280, 1100] },
    { file: "cards.png", url: "/logbook", size: [1280, 1100] },
    { file: "plan.png", url: "/plan", size: [1280, 1500] },
    { file: "trip.png", url: "/trips/red-sea-2027", size: [1280, 1500] },
    ...(own ? [{ file: "trip-form.png", url: `/trips/${own.id}`, size: [1280, 960] as [number, number], press: "Edit trip" }] : []),
    { file: "dashboard-dark.png", url: "/", size: [1280, 760], dark: true },
  ];
}

/** A small DevTools Protocol client: one page of a headless browser, driven over its WebSocket. */
async function devtools(exe: string, profile: string) {
  // A free port: a fixed one may be taken (adb uses 9333 on some computers).
  const port = await new Promise<number>((ok) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => ok(port));
    });
  });
  const proc = spawn(exe, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--lang=en-GB", "--no-first-run", `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, "about:blank"], { stdio: "ignore" });
  await waitFor(`http://127.0.0.1:${port}/json/version`, 30_000);
  const target = (await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json()) as { webSocketDebuggerUrl: string };
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, fail) => ((ws.onopen = ok), (ws.onerror = fail)));
  let next = 0;
  const waiting = new Map<number, (result: Record<string, unknown>) => void>();
  ws.onmessage = (e) => {
    const msg = JSON.parse(String(e.data)) as { id?: number; result?: Record<string, unknown> };
    // Only an answer to a call of ours: a numeric id we sent, with its callback still waiting.
    if (typeof msg.id !== "number" || !waiting.has(msg.id)) return;
    const done = waiting.get(msg.id);
    waiting.delete(msg.id);
    if (typeof done === "function") done(msg.result ?? {});
  };
  const send = (method: string, params: Record<string, unknown> = {}) =>
    new Promise<Record<string, unknown>>((ok) => {
      const id = ++next;
      waiting.set(id, ok);
      ws.send(JSON.stringify({ id, method, params }));
    });
  const close = () => {
    ws.close();
    proc.kill();
  };
  return { send, close };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const evaluate = (page: { send: (method: string, params?: Record<string, unknown>) => Promise<unknown> }, expression: string) => page.send("Runtime.evaluate", { expression });
/** Runs a function of the page with a value handed over as data, never written into the code. */
async function call(page: Parameters<typeof evaluate>[0], functionDeclaration: string, value: string) {
  const { result } = (await evaluate(page, "window")) as { result: { objectId: string } };
  const { exceptionDetails } = (await page.send("Runtime.callFunctionOn", { objectId: result.objectId, functionDeclaration, arguments: [{ value }] })) as { exceptionDetails?: { exception?: { description?: string }; text: string } };
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
}

async function shoot() {
  const env = { ...process.env, DIVEDECK_HOME: HOME, DIVEDECK_SECRET_STORE: "off", PORT: String(PORT) };
  // A dev server of its own, on its own build folder, so a running `bun run dev` is left alone.
  const up = await fetch(`${BASE}/api/dives`).then((r) => r.ok, () => false);
  // next dev adds its build folder's types to tsconfig.json; that stays out of the repository.
  const tsconfig = readFileSync(path.join(ROOT, "tsconfig.json"), "utf8");
  const app = up ? null : spawn("bunx", ["next", "dev", "-H", "127.0.0.1", "-p", String(PORT)], { cwd: ROOT, env: { ...env, NEXT_DIST_DIR: ".next-screenshots" }, stdio: "ignore", shell: true });
  const phone = spawn("bunx", ["vite", "--config", "mobile/vite.config.mts", "--host", "127.0.0.1", "--port", String(PHONE_PORT), "--strictPort", "--bypass-lock"], { cwd: ROOT, stdio: "ignore", shell: true });
  const page = await (async () => {
    await waitFor(`${BASE}/api/dives`);
    return devtools(browser(), path.join(HOME, "browser"));
  })();
  try {
    mkdirSync(OUT, { recursive: true });
    await page.send("Page.enable");
    // English, and the first-steps card put away, as for a diver who has used the app a while.
    await page.send("Page.navigate", { url: `${BASE}/api/dives` });
    await new Promise((r) => setTimeout(r, 1000));
    await page.send("Runtime.evaluate", { expression: 'localStorage.setItem("divedeck-lang", "en"); localStorage.setItem("divedeck.getStarted.dismissed", "1")' });
    const take = async (s: Shot, open: () => Promise<unknown>) => {
      await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: s.dark ? "dark" : "light" }] });
      await page.send("Emulation.setDeviceMetricsOverride", { width: s.size[0], height: s.size[1], deviceScaleFactor: s.scale ?? 1, mobile: s.size[0] < 600 });
      await open();
      // The phone app has its data at hand; the web app compiles and asks for it.
      await wait(s.file.startsWith("phone") ? 2500 : 6000);
      if (s.press) {
        await call(page, '(label) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === label).click()', s.press);
        await wait(1000);
      }
      const { data } = (await page.send("Page.captureScreenshot", { format: "png" })) as { data: string };
      writeFileSync(path.join(OUT, s.file), Buffer.from(data, "base64"));
      console.log(`docs/screenshots/${s.file}`);
    };
    for (const s of await shots()) {
      // The first load compiles the page; the shot is taken once it has loaded its data and settled.
      await fetch(BASE + s.url.split("#")[0]);
      await take(s, async () => {
        await page.send("Page.navigate", { url: "about:blank" });
        await page.send("Page.navigate", { url: BASE + s.url });
      });
    }

    // The phone app starts empty: it imports the export as a diver would.
    const file = path.join(HOME, "DiveDeck.divedeck.json");
    writeFileSync(file, await (await fetch(`${BASE}/api/export`)).text());
    const latest = ((await (await fetch(`${BASE}/api/dives`)).json()) as { dives: { id: string }[] }).dives.at(-1)!.id;
    await waitFor(PHONE_BASE);
    await page.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await page.send("Page.navigate", { url: PHONE_BASE });
    await wait(3000);
    await evaluate(page, 'localStorage.setItem("divedeck-lang", "en")');
    await page.send("Page.navigate", { url: `${PHONE_BASE}/?en` });
    await wait(3000);
    const { root } = (await page.send("DOM.getDocument")) as { root: { nodeId: number } };
    const { nodeId } = (await page.send("DOM.querySelector", { nodeId: root.nodeId, selector: "input[type=file]" })) as { nodeId: number };
    await page.send("DOM.setFileInputFiles", { nodeId, files: [file] });
    await wait(3000);
    for (const s of PHONE_SHOTS) await take(s, () => call(page, "(hash) => { location.hash = hash; }", s.url.replace("{latest}", latest)));
  } finally {
    page.close();
    for (const server of [phone, args.has("--keep") ? null : app]) {
      if (!server) continue;
      if (process.platform === "win32" && server.pid) spawnSync("taskkill", ["/pid", String(server.pid), "/t", "/f"], { stdio: "ignore" });
      else server.kill();
    }
    writeFileSync(path.join(ROOT, "tsconfig.json"), tsconfig);
  }
}

if (!args.has("--shots-only")) await seed();
if (!args.has("--seed-only")) await shoot();
