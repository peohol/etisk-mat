import { defineConfig, devices } from "@playwright/test";
import { ADMIN_STATE_PATH, adminEmailsForTestServer, adminSessionMode } from "./e2e/support/miljo";

/**
 * Ende-til-ende-testbatteriet (produksjonsklargjøringsplanen: U1–U10 bruker, A1–A10 admin).
 *
 * Kjøring: `pnpm --filter @etisk-mat/web test:e2e` (bygger + starter appen selv via webServer).
 * Appen leser publiserte oppskrifter/ingredienser LIVE fra Supabase (ADR 0141–0144), så testene
 * trenger `SUPABASE_URL`/`SUPABASE_ANON_KEY` (+ service-nøkkel for admin-flyter) i miljøet – de
 * samme variablene som `next start` ellers bruker. Tester som krever innlogging/admin gates på
 * egne E2E_*-variabler og hopper ellers over seg selv (aldri falske rødt uten oppsett).
 *
 * Siden er stengt for alle unntatt innloggede admins når Supabase er konfigurert (ADR 0166). Derfor
 * er testene delt i prosjektene `uinnlogget` (siden er faktisk stengt, admin-vakten, kontosiden),
 * `innlogget-admin` (innholdet slik admin ser det) og `innlogget-valg` (valg som lagres på kontoen).
 * De to siste bruker en admin-økt som oppsettet `admin-okt` skaffer (e2e/support/miljo.ts) og ryddes bort etterpå.
 *
 * Nettleser: bruker forhåndsinstallert Chromium når PLAYWRIGHT_BROWSERS_PATH er satt (agent-miljøet
 * har /opt/pw-browsers); ellers Playwrights egen nedlasting (CI).
 */
// Agent-/sandkassemiljøer har en forhåndsinstallert Chromium som kan være en annen versjon enn
// @playwright/test forventer – pek eksplisitt på den via env i stedet for å laste ned. I CI (uten
// env-en) brukes Playwrights egen nedlastede nettleser som vanlig.
const chromium = {
  ...devices["Desktop Chrome"],
  ...(process.env.E2E_CHROMIUM_PATH
    ? { launchOptions: { executablePath: process.env.E2E_CHROMIUM_PATH } }
    : {}),
};

// Avgjøres ÉN gang i hovedprosessen (setter ev. testadmin-e-posten i env før arbeiderne startes).
const adminMode = adminSessionMode();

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
      name: "admin-okt",
      testMatch: /support\/admin-okt\.setup\.ts/,
      teardown: "admin-opprydding",
      // Ingen sporingsfil her: den ville inneholdt testadmin-ens passord og økt (lastes opp ved feil).
      use: { ...chromium, trace: "off" },
    },
    {
      name: "admin-opprydding",
      testMatch: /support\/admin-okt\.teardown\.ts/,
      use: chromium,
    },
    {
      name: "uinnlogget",
      testMatch: /uinnlogget\/.*\.spec\.ts/,
      use: chromium,
    },
    {
      name: "innlogget-admin",
      testMatch: /innlogget-admin\/.*\.spec\.ts/,
      dependencies: ["admin-okt"],
      use: { ...chromium, storageState: ADMIN_STATE_PATH },
    },
    {
      // Endrer testadmin-ens lagrede valg, og må derfor vente til innholdstestene er ferdige.
      name: "innlogget-valg",
      testMatch: /innlogget-valg\/.*\.spec\.ts/,
      dependencies: ["innlogget-admin"],
      use: { ...chromium, storageState: ADMIN_STATE_PATH },
    },
  ],
  // Start appen selv når E2E_BASE_URL ikke peker på en kjørende instans.
  ...(process.env.E2E_BASE_URL
    ? {}
    : {
        webServer: {
          command: "pnpm exec next start --hostname 127.0.0.1 --port 3000",
          url: "http://127.0.0.1:3000",
          // En allerede kjørende app kjenner ikke den nye testadmin-e-posten – start alltid egen.
          reuseExistingServer: !process.env.CI && adminMode.kind !== "ephemeral",
          timeout: 120_000,
          // Testadmin-en må være admin i appen testene starter – og bare der.
          env: { ADMIN_EMAILS: adminEmailsForTestServer(adminMode) },
        },
      }),
});
