import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: { "@": root("./") },
  },
  test: {
    include: ["lib/**/*.test.ts", "app/**/*.test.ts", "mcp/**/*.test.ts", "components/**/*.test.ts", "mobile/src/**/*.test.ts", "*.test.ts"],
    // The first date formatting loads ICU data, which can take over 5 s on a cold Windows CI runner.
    testTimeout: 20_000,
    coverage: {
      provider: "v8",
      include: ["lib/**/*.ts", "app/api/**/*.ts", "mobile/src/**/*.ts", "proxy.ts"],
      // The language hook needs a browser (localStorage, navigator); the pages exercise it.
      // So do the phone app's hooks and what draws without React.
      exclude: [
        "**/*.test.ts",
        "lib/i18n/useLang.ts",
        ...["crash", "notices", "phoneTestKit", "shell", "useHashPath", "vite-env.d", "server/navigation", "server/start"].map((f) => `mobile/src/${f}.ts`),
      ],
      reporter: ["text-summary", "text", "json-summary"],
      // Raised as the port grows; CI fails when a change drops coverage below these.
      thresholds: { statements: 95, branches: 90, functions: 95, lines: 97 },
    },
  },
});
