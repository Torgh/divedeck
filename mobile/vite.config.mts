import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// The phone app: a static React build that Capacitor wraps into an Android app (see capacitor.config.ts).
export default defineConfig({
  root: here("./"),
  base: "./",
  plugins: [react()],
  // The diver's own build ("for me", mobile/scripts/personal.ts) passes their Google Drive sign-in
  // here; every other build gets an empty string, so no credential ever reaches it.
  define: { __DIVEDECK_PERSONAL__: JSON.stringify(process.env.DIVEDECK_PERSONAL_BUILD ?? "") },
  resolve: {
    alias: [
      // The shared components link with next/link; on the phone a plain link to the screen after "#".
      { find: /^next\/link$/, replacement: here("./src/Link.tsx") },
      // Shares lib/, the components and the styles with the desktop app, under the same "@/..." imports.
      { find: "@", replacement: here("../") },
    ],
  },
  build: {
    outDir: here("./dist"),
    emptyOutDir: true,
    target: "es2022",
    // The start file holds React, lib/ and the three languages' texts (~670 kB, read from the phone
    // rather than downloaded); the screens and the Markdown renderer load when first opened.
    // Warn above 750 kB, so a screen pulled back into the start file stands out.
    chunkSizeWarningLimit: 750,
  },
  // Reachable from the emulator (10.0.2.2) and phones on the same Wi-Fi for live reload.
  server: { host: true, port: 5173, strictPort: true },
});
