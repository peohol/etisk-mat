import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Tester bor sammen med kildekoden i hver pakke; web-appens seed-data og import-pakken testes også.
    include: [
      "packages/**/src/**/*.test.ts",
      "apps/web/src/**/*.test.ts",
    ],
    environment: "node",
    passWithNoTests: false,
  },
});
