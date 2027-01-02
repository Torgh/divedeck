import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, normalizePath, type Plugin } from "vite";
import { buildVersion } from "../scripts/buildVersion";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/**
 * The phone runs the web app's API handlers and stores itself (src/server): what they need of a PC is
 * swapped for the phone's own. So are the languages' texts, to read only the one in use.
 */
const SWAPS: Record<string, string> = {
  [normalizePath(here("../lib/server/backends.ts"))]: here("./src/server/backends.ts"),
  [normalizePath(here("../lib/server/files.ts"))]: here("./src/server/files.ts"),
  [normalizePath(here("../lib/i18n/messages.ts"))]: here("./src/messages.ts"),
};
const phoneServer: Plugin = {
  name: "divedeck-phone-server",
  enforce: "pre",
  async resolveId(source, importer, options) {
    if (!importer || !/(^|\/)(backends|files|messages)$/.test(source)) return null;
    const found = await this.resolve(source, importer, { ...options, skipSelf: true });
    return (found && SWAPS[normalizePath(found.id)]) || found;
  },
};

// The phone app: a static React build that Capacitor wraps into an Android app (see capacitor.config.ts).
export default defineConfig({
  root: here("./"),
  base: "./",
  plugins: [phoneServer, react()],
  // The diver's own build ("for me", mobile/scripts/personal.ts) passes their Google Drive sign-in
  // here; every other build gets an empty string, so no credential ever reaches it.
  define: {
    __DIVEDECK_PERSONAL__: JSON.stringify(process.env.DIVEDECK_PERSONAL_BUILD ?? ""),
    // Shown in Settings, and with an error (lib/appVersion.ts).
    "process.env.NEXT_PUBLIC_APP_VERSION": JSON.stringify(buildVersion()),
    // Read by the trip page for its link to TripDeck on the PC, which the phone doesn't show.
    "process.env.NEXT_PUBLIC_TRIPDECK_URL": "undefined",
  },
  resolve: {
    alias: [
      // The shared components link with next/link; on the phone a plain link to the screen after "#".
      { find: /^next\/link$/, replacement: here("./src/Link.tsx") },
      { find: /^next\/navigation$/, replacement: here("./src/server/navigation.ts") },
      { find: /^next\/server$/, replacement: here("./src/server/next.ts") },
      // Shares lib/, the components and the styles with the desktop app, under the same "@/..." imports.
      { find: "@", replacement: here("../") },
    ],
  },
  build: {
    outDir: here("./dist"),
    emptyOutDir: true,
    target: "es2022",
    // The start file holds React, lib/ and the English texts (~550 kB, read from the phone rather than
    // downloaded); the language in use, the screens and the Markdown renderer load when needed.
    // Warn above 600 kB, so a screen or a language pulled back into the start file stands out.
    chunkSizeWarningLimit: 600,
  },
  // Reachable from the emulator (10.0.2.2) and phones on the same Wi-Fi for live reload.
  server: { host: true, port: 5173, strictPort: true },
});
