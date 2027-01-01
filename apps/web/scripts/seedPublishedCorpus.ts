/**
 * Kontrollert dev-seed av det PUBLISERTE korpuset mot et Supabase **dev/test**-prosjekt (ADR 0133).
 *
 * Skriver HELE det publiserte korpuset (alle publiserte oppskrifter fra pipeline-køen + pipeline-
 * ingrediens-utkast + kilde-records/snapshots), med Matvaretabellen-korpuset som FK-grunnlag
 * (idempotent). En oppskrift med åpne datahull hoppes over, målt med samme regel og data som «Gjør synlig»
 * (ADR 0190); derfor ligger skriptet i nettappen. Uten nøkler til databasen måles hullene bare mot filene i
 * repoet, og flere oppskrifter ser da ut til å mangle data enn det som er tilfellet. Standard er DRY-RUN. Faktisk skriving krever eksplisitt opt-in via miljøvariabler – se
 * docs/runbooks/seed-published-corpus-dev.md og `.env.example`.
 *
 * Dry-run (default; skriver ingenting):
 *   pnpm seed:published-corpus
 *
 * Faktisk skriving mot et DEV-prosjekt (eksplisitt opt-in; aldri produksjon):
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… ALLOW_DEV_SEED=true \
 *     pnpm seed:published-corpus
 *
 * Tving dry-run selv med opt-in:
 *   … ALLOW_DEV_SEED=true SEED_DRY_RUN=true pnpm seed:published-corpus
 *
 * Secrets leses KUN fra miljøet og logges aldri.
 */
import { appendFileSync } from "node:fs";
import {
  formatPublishedCorpusDevSeedStepSummary,
  runPublishedCorpusDevSeed,
} from "@etisk-mat/repository/published-corpus-dev-seed";
import { describeRecipeDataGaps } from "../src/app/admin/_components/labels";
import { loadRecipeDataGapsByRecipe } from "../src/data/recipe-readiness";
import { createSupabaseAdminClient } from "../src/lib/supabase/admin";

const dryRun = process.argv.includes("--dry-run");

async function main(): Promise<void> {
  if (createSupabaseAdminClient() === null) {
    console.log(
      "Merk: uten tilgang til databasen måles datahullene bare mot filene i repoet. Lista over oppskrifter " +
        "som hoppes over, blir da for lang.",
    );
  }
  const result = await runPublishedCorpusDevSeed({
    env: process.env,
    dryRun,
    loadDataGaps: async (recipeIds) =>
      new Map(
        [...(await loadRecipeDataGapsByRecipe(recipeIds))].map(([id, gaps]) => [
          id,
          describeRecipeDataGaps(gaps),
        ]),
      ),
  });

  // GitHub Actions: legg til en strukturert Step Summary (ingen secrets, ikke hele datasettet).
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    appendFileSync(summaryPath, `${formatPublishedCorpusDevSeedStepSummary(result)}\n`);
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
