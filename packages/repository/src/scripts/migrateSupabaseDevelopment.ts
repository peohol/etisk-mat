/**
 * Guarded manuell kjøring av Supabase-migrasjonene mot et SENERE Supabase **dev/test**-prosjekt.
 *
 * Denne kommandoen kjører repoets SQL-migrasjoner (supabase/migrations/*.sql) i sortert rekkefølge.
 * Standard er DRY-RUN (lister hvilke filer som VILLE kjørt, kobler ikke til). Faktisk migrering krever
 * eksplisitt opt-in via miljøvariabler – se docs/runbooks/migrate-supabase-development.md og `.env.example`.
 *
 * Kjøres lokalt eller fra den manuelle GitHub Actions-workflowen
 * (`.github/workflows/migrate-supabase-development.yml`, kun `workflow_dispatch`).
 *
 * Dry-run (default; kjører ingenting):
 *   pnpm migrate:supabase:development
 *
 * Faktisk migrering mot et DEV-prosjekt (eksplisitt opt-in; aldri produksjon):
 *   MIGRATE_DRY_RUN=false MIGRATE_ALLOW=true MIGRATE_CONFIRM_TARGET=DEV \
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… SUPABASE_DB_URL=… \
 *     pnpm migrate:supabase:development
 *
 * Secrets/connection-string leses KUN fra miljøet og logges aldri.
 */
import { appendFileSync } from "node:fs";
import { formatMigrationStepSummary, runSupabaseDevMigrations } from "../migrate/devMigrate";

async function main(): Promise<void> {
  const result = await runSupabaseDevMigrations({ env: process.env });

  // GitHub Actions: legg til en strukturert Step Summary (ingen secrets, ingen connection-string).
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    appendFileSync(summaryPath, `${formatMigrationStepSummary(result)}\n`);
  }

  // Blokkert, eller migrering forsøkt men feilet → exit-kode 1 (synlig i CI/manuell kjøring).
  if (
    result.mode === "blocked" ||
    result.errors.length > 0 ||
    (result.mode === "write" && !result.wrote)
  ) {
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
