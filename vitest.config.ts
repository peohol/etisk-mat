import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Tester bor sammen med kildekoden i hver pakke.
    include: ["packages/**/src/**/*.test.ts"],
    environment: "node",
    passWithNoTests: false,
  },
});
