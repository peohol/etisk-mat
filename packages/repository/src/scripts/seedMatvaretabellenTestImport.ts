/**
 * Kontrollert dev-seed av Matvaretabellen-testimporten mot et SENERE Supabase **dev/test**-prosjekt.
 *
 * Denne kommandoen seeder de 5 eksisterende snapshot-ingrediensene (ingen Matvaretabellen-API-kall,
 * ingen flere ingredienser, ingen publisering). Standard er DRY-RUN. Faktisk skriving krever eksplisitt
 * opt-in via miljøvariabler – se docs/runbooks/seed-matvaretabellen-dev.md og `.env.example`.
 *
 * Kjøres lokalt eller fra den manuelle GitHub Actions-workflowen
 * (`.github/workflows/seed-matvaretabellen-dev.yml`, kun `workflow_dispatch`).
 *
 * Dry-run (default; skriver ingenting):
 *   pnpm seed:matvaretabellen:test
 *
 * Faktisk skriving mot et DEV-prosjekt (eksplisitt opt-in; aldri produksjon):
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… ALLOW_DEV_SEED=true \
 *     pnpm seed:matvaretabellen:test
 *
 * Tving dry-run selv med opt-in:
 *   … ALLOW_DEV_SEED=true SEED_DRY_RUN=true pnpm seed:matvaretabellen:test
 *
 * Secrets leses KUN fra miljøet og logges aldri.
 */
import { appendFileSync } from "node:fs";
import { formatDevSeedStepSummary, runMatvaretabellenDevSeed } from "../import/devSeed";

const dryRun = process.argv.includes("--dry-run");

async function main(): Promise<void> {
  const result = await runMatvaretabellenDevSeed({ env: process.env, dryRun });

  // GitHub Actions: legg til en strukturert Step Summary (ingen secrets, ikke hele datasettet).
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    appendFileSync(summaryPath, `${formatDevSeedStepSummary(result)}\n`);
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
