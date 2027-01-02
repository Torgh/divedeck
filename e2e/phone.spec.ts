import { readFile } from "node:fs/promises";
import { addByHand, expect, overflow, test } from "./fixtures";

test("a dive added on the phone is still there after a restart", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Add a dive by hand" }).click();
  await addByHand(page, { start: "2026-06-14T10:30", depth: "18", minutes: "45", site: "Test Reef" });

  await page.goto("/");
  await page.reload();
  await page.goto("/#/dives");
  await expect(page.locator(".dive-row", { hasText: "Test Reef" })).toBeVisible();
});

test("the settings say which version this is", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Load sample dives" }).click();
  await expect(page.getByText(/Loaded \d+ sample dives/)).toBeVisible();
  await page.goto("/#/settings");
  const about = page.getByRole("region", { name: "About DiveDeck" });
  await expect(about.getByText(/^Version (\d+\.\d+\.\d+|unknown)/)).toBeVisible();
  // There is no internet in the tests.
  await about.getByRole("button", { name: "Check for a new version" }).click();
  await expect(about.getByText(/GitHub can't be reached/)).toBeVisible();
  expect(await overflow(page), "the settings").toBeLessThanOrEqual(0);
});

test("a dive computer's file opens on the phone", async ({ page }) => {
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import a UDDF file" }).click();
  await (await chooser).setFiles("fixtures/uddf/shearwater-style.uddf");
  // A file with one new dive opens that dive.
  await expect(page.getByRole("heading", { level: 1, name: "Dive #1" })).toBeVisible();
  await page.goto("/#/dives");
  await expect(page.locator(".dive-row")).toHaveCount(1);
});

test("several files go in at once, with a Subsurface logbook's sites on the map", async ({ page }) => {
  const ssrf = `<divelog program="subsurface" version="3"><divesites><site uuid="1a" name="Blue Hole" gps="28.572081 34.537123"/></divesites><dives><dive number="1" divesiteid="1a" date="2026-05-02" time="10:00:00" duration="40:00 min"><divecomputer model="X"><depth max="20.0 m" mean="12.0 m"/><sample time="0:10 min" depth="2.0 m"/><sample time="20:00 min" depth="20.0 m"/><sample time="40:00 min" depth="0.0 m"/></divecomputer></dive></dives></divelog>`;
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import a UDDF file" }).click();
  await (await chooser).setFiles([
    { name: "one.uddf", mimeType: "application/xml", buffer: await readFile("fixtures/uddf/shearwater-style.uddf") },
    { name: "log.ssrf", mimeType: "application/xml", buffer: Buffer.from(ssrf) },
    { name: "table.csv", mimeType: "text/csv", buffer: Buffer.from("date,depth\n2026-01-01,10") },
  ]);
  await expect(page.getByText("2 new dives. Choose these one at a time: table.csv")).toBeVisible();
  await expect(page.locator(".dive-row")).toHaveCount(2);
  await page.goto("/#/sites");
  // The name on its dot: only a site with a position has one (a <title>, so never "visible").
  await expect(page.locator("svg title", { hasText: "Blue Hole" }).first()).toBeAttached();
});

test("the sample dives open without the internet and fit the screen", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Load sample dives" }).click();
  await expect(page.getByText(/Loaded \d+ sample dives/)).toBeVisible();
  expect(await overflow(page), "the dashboard").toBeLessThanOrEqual(0);

  await page.goto("/#/dives");
  await expect(page.locator(".dive-row").first()).toBeVisible();
  expect(await overflow(page), "the dive log").toBeLessThanOrEqual(0);

  await page.locator(".dive-row").first().click();
  await expect(page.getByRole("heading", { level: 1, name: /Dive #/ })).toBeVisible();
  expect(await overflow(page), "a dive").toBeLessThanOrEqual(0);
});

test("today's dive and the dive centre's card fit the screen", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Load sample dives" }).click();
  await expect(page.getByText(/Loaded \d+ sample dives/)).toBeVisible();
  await page.goto("/#/today");
  await expect(page.getByText("No dives today or tomorrow")).toBeVisible();
  await page.goto("/#/logbook/card");
  await expect(page.getByRole("heading", { level: 1, name: "Card for the dive centre" })).toBeVisible();
  expect(await overflow(page), "the card").toBeLessThanOrEqual(0);
});

test("a trip's dives come from TripDeck's phone app and go back", async ({ page }) => {
  const plan = { name: "Malta", startDate: "2027-05-01", endDate: "2027-05-03", flights: [], diveCost: null, dives: [{ itemId: "d", title: "Blue Hole", site: "Blue Hole", date: "2027-05-01", maxDepthM: 18, gas: "air", dives: 1 }] };
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import a UDDF file" }).click();
  await (await chooser).setFiles({ name: "Malta.dives.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ format: "tripdeck/dive-plan", version: 1, id: "trip-1", plan })) });
  await expect(page.getByRole("heading", { level: 1, name: "Malta" })).toBeVisible();
  await expect(page.getByText("Blue Hole").first()).toBeVisible();
  expect(await overflow(page), "the trip").toBeLessThanOrEqual(0);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Send to TripDeck" }).click();
  const back = JSON.parse(await readFile(await (await download).path(), "utf8"));
  expect(back).toMatchObject({ format: "divedeck/trip", version: 1, id: "trip-1", trip: { own: false, dives: [{ itemId: "d" }] } });
});

test("a backup brings the log back on another phone", async ({ page, browser }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Add a dive by hand" }).click();
  await addByHand(page, { start: "2026-06-14T10:30", depth: "18", minutes: "45", site: "Test Reef" });
  await page.goto("/#/");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save a backup" }).click();
  const file = await (await download).path();
  await expect(page.getByText("Backup saved.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save a backup" })).toHaveCount(0);

  const other = await (await browser.newContext()).newPage();
  await other.goto(page.url());
  const chooser = other.waitForEvent("filechooser");
  await other.getByRole("button", { name: "Restore from a backup" }).click();
  await (await chooser).setFiles({ name: "DiveDeck backup.divedeck.json", mimeType: "application/json", buffer: await readFile(file) });
  await expect(other.getByText("Your log is back.")).toBeVisible();
  await expect(other.getByRole("button", { name: "Save a backup" })).toHaveCount(0);
  await other.goto("/#/dives");
  await expect(other.locator(".dive-row", { hasText: "Test Reef" })).toBeVisible();
  await other.context().close();
});

test("a log that can't be read isn't shown as an empty phone", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Add a dive by hand" }).click();
  await addByHand(page, { start: "2026-06-14T10:30", depth: "18", minutes: "45", site: "Test Reef" });
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((done) => {
      const open = indexedDB.open("Disc");
      open.onsuccess = () => done(open.result);
    });
    const store = db.transaction("FileStorage", "readwrite").objectStore("FileStorage");
    await new Promise<void>((done) => {
      const get = store.get("/DATA/log.divedeck.json");
      get.onsuccess = () => (store.put({ ...get.result, content: '{"cut' }).onsuccess = () => done());
    });
    db.close();
  });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Your log can't be read" })).toBeVisible();
  expect(await overflow(page), "the notice").toBeLessThanOrEqual(0);
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Go on without the damaged part" }).click();
  await expect(page.getByText("This is what could be read.")).toBeVisible();
  await page.goto("/#/dives");
  await expect(page.locator(".dive-row", { hasText: "Test Reef" })).toBeVisible();
});

test("a phone without a PC isn't told to send anything there", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Start on this phone" })).toBeVisible();
  await page.getByRole("button", { name: "Add a dive by hand" }).click();
  await addByHand(page, { start: "2026-06-14T10:30", depth: "18", minutes: "45", site: "Test Reef" });
  const file = page.locator(".file-link");
  await expect(file).toContainText("back up");
  await expect(file).not.toContainText(/offline|to send/i);

  await page.goto("/#/file");
  await expect(page.getByRole("button", { name: "Send to PC" })).toBeHidden();
  await page.getByText("DiveDeck on a PC?").click();
  await expect(page.getByRole("button", { name: "Send to PC" })).toBeVisible();

  await page.goto("/#/ask");
  await page.getByRole("button", { name: "How can I use less gas?" }).click();
  await expect(page.getByRole("textbox", { name: "Your question" })).toHaveValue("How can I use less gas?");
  await page.getByRole("link", { name: /Test Reef/ }).click();
  await expect(page.getByText("Written from the numbers alone, without AI.")).toBeVisible();
  await expect(page.locator("main")).not.toContainText("on the PC");
});

test("Claude's answer is kept with the dive as its debrief", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Add a dive by hand" }).click();
  await addByHand(page, { start: "2026-06-14T10:30", depth: "18", minutes: "45", site: "Test Reef" });
  await page.goto("/#/ask");
  await page.getByRole("link", { name: /Test Reef/ }).click();
  await page.getByText("Save Claude's answer here").click();
  await page.getByRole("textbox", { name: "Claude's answer" }).fill("A calm dive.\n\nTry a **longer stop** next time.");
  await page.getByRole("button", { name: "Save as debrief" }).click();
  await expect(page.locator(".review strong", { hasText: "longer stop" })).toBeVisible();
  expect(await overflow(page), "the debrief").toBeLessThanOrEqual(0);
  await page.reload();
  await expect(page.locator(".review strong", { hasText: "longer stop" })).toBeVisible();
});

test("dive sites are found and chosen on the phone, with the sea's forecast", async ({ page }) => {
  const day = new Date().toISOString().slice(0, 10);
  const answer = (json: object) => ({ json, headers: { "access-control-allow-origin": "*" } });
  await page.route(/geocoding-api/, (r) => r.fulfill(answer({ results: [{ latitude: 28.48, longitude: 34.49, name: "Dahab", country: "Egypt" }] })));
  await page.route(/overpass/, (r) => r.fulfill(answer({ elements: [{ type: "node", id: 2, lat: 28.57, lon: 34.52, tags: { name: "Blue Hole", "scuba_diving:maxdepth": "30" } }, { type: "node", id: 3, lat: 28.58, lon: 34.53, tags: { name: "Canyon" } }] })));
  await page.route(/marine-api/, (r) => r.fulfill(answer({ daily: { time: [day], wave_height_max: [0.8], wave_period_max: [5] }, hourly: { time: [`${day}T10:00`], sea_surface_temperature: [23], ocean_current_velocity: [1.852] } })));
  await page.goto("/");
  await page.getByRole("button", { name: "Load sample dives" }).click();
  await expect(page.getByText(/Loaded \d+ sample dives/)).toBeVisible();
  await page.goto("/#/trips/new");
  await page.getByLabel(/name/i).first().fill("Red Sea");
  await page.getByRole("button", { name: "Save trip" }).click();
  await page.getByRole("tab", { name: /Sites and notes/ }).click();
  await page.getByLabel(/Around/).fill("Dahab");
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("button", { name: "Add Blue Hole" }).click();
  await expect(page.getByRole("heading", { level: 3, name: "Blue Hole" })).toBeVisible();
  // The other results stay, to add more.
  await expect(page.getByRole("button", { name: "Add Canyon" })).toBeVisible();
  await page.getByRole("button", { name: "Sea forecast" }).click();
  await expect(page.getByText("waves to 0.8 m · water 23 °C · current to 1 kn")).toBeVisible();
  expect(await overflow(page), "the sites").toBeLessThanOrEqual(0);
});
