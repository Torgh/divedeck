import { expect, test as base, type Page } from "@playwright/test";

/** An uncaught error in the app fails the test. The internet is off: see playwright.config.ts. */
export const test = base.extend<{ noErrors: void }>({
  noErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));
      await use();
      expect(errors, "uncaught errors in the page").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Fills in the form for a dive without a dive computer's file, the same on the desktop and the phone. */
export async function addByHand(page: Page, dive: { start: string; depth: string; minutes: string; site: string }) {
  await page.getByLabel("Date and time").fill(dive.start);
  await page.getByLabel("Max depth").fill(dive.depth);
  await page.getByLabel("Dive time").fill(dive.minutes);
  await page.getByLabel("Dive site").fill(dive.site);
  await page.getByRole("button", { name: "Add the dive" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Dive #1" })).toBeVisible();
}

/** How far the page is wider than the screen: a phone would scroll sideways. */
export const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
