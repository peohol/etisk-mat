import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Tester bor sammen med kildekoden i hver pakke; web-appens seed-data og worker-workflowene testes også.
    include: [
      "packages/**/src/**/*.test.ts",
      "apps/web/src/**/*.test.ts",
      "apps/worker/src/**/*.test.ts",
    ],
    environment: "node",
    passWithNoTests: false,
  },
});
