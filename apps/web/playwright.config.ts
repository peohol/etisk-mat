import { defineConfig, devices } from "@playwright/test";

/**
 * Ende-til-ende-testbatteriet (produksjonsklargjøringsplanen: U1–U10 bruker, A1–A10 admin).
 *
 * Kjøring: `pnpm --filter @etisk-mat/web test:e2e` (bygger + starter appen selv via webServer).
 * Appen leser publiserte oppskrifter/ingredienser LIVE fra Supabase (ADR 0141–0144), så testene
 * trenger `SUPABASE_URL`/`SUPABASE_ANON_KEY` (+ service-nøkkel for admin-flyter) i miljøet – de
 * samme variablene som `next start` ellers bruker. Tester som krever innlogging/admin gates på
 * egne E2E_*-variabler og hopper ellers over seg selv (aldri falske rødt uten oppsett).
 *
 * Nettleser: bruker forhåndsinstallert Chromium når PLAYWRIGHT_BROWSERS_PATH er satt (agent-miljøet
 * har /opt/pw-browsers); ellers Playwrights egen nedlasting (CI).
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"]] : [["list"]],
  timeout: 45_000,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000",
    trace: "retain-on-failure",
    locale: "nb-NO",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // Agent-/sandkassemiljøer har en forhåndsinstallert Chromium som kan være en annen versjon
        // enn @playwright/test forventer – pek eksplisitt på den via env i stedet for å laste ned.
        // I CI (uten env-en) brukes Playwrights egen nedlastede nettleser som vanlig.
        ...(process.env.E2E_CHROMIUM_PATH
          ? { launchOptions: { executablePath: process.env.E2E_CHROMIUM_PATH } }
          : {}),
      },
    },
  ],
  // Start appen selv når E2E_BASE_URL ikke peker på en kjørende instans.
  ...(process.env.E2E_BASE_URL
    ? {}
    : {
        webServer: {
          command: "pnpm exec next start --hostname 127.0.0.1 --port 3000",
          url: "http://127.0.0.1:3000",
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
        },
      }),
});
