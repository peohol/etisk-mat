/**
 * Kontrollert dev-seed av eksempeloppskriftene mot et Supabase **dev/test**-prosjekt (ADR 0049).
 *
 * Seeder de 3 eksempeloppskriftene (+ 5 eksempelingredienser og 3 kilde-snapshots), og kjører
 * Matvaretabellen-testimporten først som FK-grunnlag (idempotent). Ingen API-kall, ingen
 * publisering. Standard er DRY-RUN. Faktisk skriving krever eksplisitt opt-in via miljøvariabler –
 * se docs/runbooks/seed-example-recipes-dev.md og `.env.example`.
 *
 * Kjøres lokalt eller fra den manuelle GitHub Actions-workflowen
 * (`.github/workflows/seed-example-recipes-dev.yml`, kun `workflow_dispatch`).
 *
 * Dry-run (default; skriver ingenting):
 *   pnpm seed:example-recipes
 *
 * Faktisk skriving mot et DEV-prosjekt (eksplisitt opt-in; aldri produksjon):
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… ALLOW_DEV_SEED=true \
 *     pnpm seed:example-recipes
 *
 * Tving dry-run selv med opt-in:
 *   … ALLOW_DEV_SEED=true SEED_DRY_RUN=true pnpm seed:example-recipes
 *
 * Secrets leses KUN fra miljøet og logges aldri.
 */
import { appendFileSync } from "node:fs";
import {
  formatExampleRecipesDevSeedStepSummary,
  runExampleRecipesDevSeed,
} from "../import/exampleRecipesDevSeed";

const dryRun = process.argv.includes("--dry-run");

async function main(): Promise<void> {
  const result = await runExampleRecipesDevSeed({ env: process.env, dryRun });

  // GitHub Actions: legg til en strukturert Step Summary (ingen secrets, ikke hele datasettet).
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    appendFileSync(summaryPath, `${formatExampleRecipesDevSeedStepSummary(result)}\n`);
  }

  // Blokkert, eller skriving forsøkt men feilet → exit-kode 1 (synlig i CI/manuell kjøring).
  if (result.mode === "blocked" || (result.mode === "write" && !result.wrote)) {
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
