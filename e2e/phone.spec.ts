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
