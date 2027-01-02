import { addByHand, expect, test } from "./fixtures";

const FILE = "fixtures/uddf/shearwater-style.uddf";

test.beforeEach(async ({ request }) => {
  // Deletes everything it finds, so only ever in the tests' own folder on this computer.
  const { active, local } = await (await request.get("/api/storage")).json();
  expect(active).toBe("local");
  expect(local.folder).toContain("divedeck-e2e");
  for (const { id } of (await (await request.get("/api/dives")).json()).dives) await request.delete(`/api/dives/${id}`);
  for (const { id } of (await (await request.get("/api/dives/bin")).json()).dives) await request.delete(`/api/dives/bin/${id}`);
  expect((await (await request.get("/api/dives")).json()).dives).toEqual([]);
});

test("a dive computer's file goes into the log once, and its dive opens", async ({ page }) => {
  await page.goto("/import");
  await page.locator("input[type=file]").setInputFiles(FILE);
  await expect(page.getByText("1 new dive", { exact: true })).toBeVisible();

  await page.locator("input[type=file]").setInputFiles(FILE);
  await expect(page.getByText("0 new dives", { exact: true })).toBeVisible();
  await expect(page.getByText("1 already in the log").first()).toBeVisible();

  await page.getByRole("link", { name: "Open the dive log" }).click();
  await expect(page.locator(".dive-row")).toHaveCount(1);
  await page.locator(".dive-row").click();
  await expect(page.getByRole("heading", { level: 1, name: "Dive #1" })).toBeVisible();
});

test("a file that is not a dive log is refused, and the log stays empty", async ({ page, request }) => {
  await page.goto("/import");
  await page.locator("input[type=file]").setInputFiles({ name: "holiday.uddf", mimeType: "application/xml", buffer: Buffer.from("not a dive") });
  await expect(page.getByRole("heading", { name: "Nothing imported" })).toBeVisible();
  expect((await (await request.get("/api/dives")).json()).dives).toEqual([]);
});

test("what the diver fills in is saved on the computer, not only in the browser", async ({ page }) => {
  await page.goto("/dives/new");
  await addByHand(page, { start: "2026-06-14T10:30", depth: "18", minutes: "45", site: "Test Reef" });

  await page.getByRole("tab", { name: "Details" }).click();
  await page.getByLabel("Buddy").fill("Sam");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("with Sam")).toBeVisible();

  // Another browser, with nothing of its own, gets the dive from the computer.
  await page.evaluate(() => localStorage.clear());
  await page.goto("/dives");
  await page.locator(".dive-row", { hasText: "Test Reef" }).click();
  await expect(page.getByText("with Sam")).toBeVisible();
});

test("the settings say which version this is", async ({ page }) => {
  await page.goto("/settings#about");
  await expect(page.getByRole("region", { name: "About DiveDeck" }).getByText(/^Version (\d+\.\d+\.\d+|unknown)/)).toBeVisible();
});
