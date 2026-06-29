/**
 * Kontrollert dev-seed av det PUBLISERTE korpuset mot et Supabase **dev/test**-prosjekt (ADR 0132).
 *
 * Skriver HELE det publiserte korpuset (alle publiserte oppskrifter fra pipeline-køen + pipeline-
 * ingrediens-utkast + kilde-records/snapshots), med Matvaretabellen-korpuset som FK-grunnlag
 * (idempotent). Ingen API-kall, ingenting publiseres på nytt – radene speiler det web-bundlet allerede
 * viser. Standard er DRY-RUN. Faktisk skriving krever eksplisitt opt-in via miljøvariabler – se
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
} from "../import/publishedCorpusDevSeed";

const dryRun = process.argv.includes("--dry-run");

async function main(): Promise<void> {
  const result = await runPublishedCorpusDevSeed({ env: process.env, dryRun });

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
