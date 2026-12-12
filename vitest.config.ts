import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Web-appen bruker `@/`-alias (tsconfig paths → apps/web/src). Speil det for vitest, slik at
  // tester kan importere app-laget (f.eks. seed-/visningsmoduler) på samme måte som Next gjør.
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./apps/web/src", import.meta.url)),
    },
  },
  test: {
    // Tester bor sammen med kildekoden i hver pakke; web-appens seed-data og worker-workflowene testes også.
    include: [
      "packages/**/src/**/*.test.ts",
      "apps/web/src/**/*.test.ts",
      "apps/worker/src/**/*.test.ts",
      // Kontrollomfanget for CI/Vercel (ren Node, ADR 20261212-d125).
      "scripts/**/*.test.mjs",
    ],
    environment: "node",
    passWithNoTests: false,
  },
});
