import os from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const DESKTOP = "http://127.0.0.1:3220";
const PHONE = "http://127.0.0.1:3221";
const PHONE_DIST = "../node_modules/.cache/e2e-phone";

/** No keys and no cloud folder, whatever .env.local and the system say: the same app everywhere. */
const CLEAN = {
  // Dives made by the tests never reach the real log.
  DIVEDECK_HOME: path.join(os.tmpdir(), "divedeck-e2e"),
  DIVEDECK_DB: "",
  DIVEDECK_CONFIG: "",
  AI_DIVING_MONITOR_HOME: "",
  AI_DIVING_MONITOR_DB: "",
  AI_DIVING_MONITOR_CONFIG: "",
  DIVEDECK_SECRET_STORE: "off",
  DIVEDECK_PERSONAL_BUILD: "",
  GOOGLE_CLIENT_ID: "",
  GOOGLE_CLIENT_SECRET: "",
  ANTHROPIC_API_KEY: "",
  OPENAI_API_KEY: "",
  OneDrive: "",
  OneDriveConsumer: "",
  OneDriveCommercial: "",
  NEXT_TELEMETRY_DISABLED: "1",
  // A build folder of its own, so a running `bun run dev` is left alone.
  NEXT_DIST_DIR: ".next-e2e",
};

/**
 * Map tiles and Google Drive fail as they do offline, so the tests depend on nobody's server: the browser
 * finds no address but this computer's.
 */
const NO_INTERNET = { args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"] };

// The production build of both apps, on ports of their own. A server that is already running there is
// never reused: the tests delete every dive they find.
export default defineConfig({
  testDir: "e2e",
  // The desktop tests share one dive log.
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: { locale: "en-GB", timezoneId: "Europe/Warsaw", trace: "retain-on-failure", serviceWorkers: "block", launchOptions: NO_INTERNET },
  projects: [
    { name: "desktop", testMatch: "desktop.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, baseURL: DESKTOP } },
    { name: "phone", testMatch: "phone.spec.ts", use: { ...devices["Pixel 7"], baseURL: PHONE } },
  ],
  webServer: [
    {
      // Idle connections stay open: one closed just as a test used it again failed the test.
      command: "bun run build && bunx next start -H 127.0.0.1 -p 3220 --keepAliveTimeout 120000",
      url: DESKTOP,
      env: CLEAN,
      timeout: 240_000,
      reuseExistingServer: false,
    },
    {
      command: `bun run build:mobile --outDir ${PHONE_DIST} && bunx vite preview --config mobile/vite.config.mts --outDir ${PHONE_DIST} --host 127.0.0.1 --port 3221 --strictPort`,
      url: PHONE,
      env: CLEAN,
      timeout: 120_000,
      reuseExistingServer: false,
    },
  ],
});
