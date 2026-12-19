import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    setupFiles: ["./vitest.setup.ts"],
    coverage: {
      provider: "v8",
      include: ["src/lib/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/generated/**"],
      thresholds: {
        statements: 80,
        branches: 80,
        functions: 80,
        lines: 80,
        // Critical modules (Rule 08, Restriction 3) must cover every branch.
        "src/lib/clinical-crypto.ts": { branches: 100 },
        "src/lib/billing.ts": { branches: 100 },
        "src/lib/pix-brcode.ts": { branches: 100 },
        "src/lib/fiscal-utils.ts": { branches: 100 },
      },
    },
  },
});
