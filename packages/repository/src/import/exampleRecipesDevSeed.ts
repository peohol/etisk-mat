// Guarded dev-seed for eksempeloppskriftene (ADR 0049).
//
// Gjør det MULIG og TRYGT å seede de tre eksempeloppskriftene (+ ingrediensene/kilde-snapshotene de
// trenger) til et Supabase **dev/test**-prosjekt. Gjenbruker NØYAKTIG samme sikkerhetsbarrierer som
// Matvaretabellen-dev-seeden (`evaluateDevSeedGuard`): standard er dry-run, skriving krever
// `ALLOW_DEV_SEED=true` + Supabase-env + ikke produksjon. Siden demo-oppskriften refererer
// Matvaretabellen-ingrediensene, kjøres den importen først (idempotent) – godkjenningskravet for
// Matvaretabellen-kilden gjelder derfor også her.
//
// Logikken er ren og testbar uten live Supabase (repo-byggeren er injiserbar). Se runbook:
// docs/runbooks/seed-example-recipes-dev.md.

import { createSupabaseServerClient } from "../supabase/client";
import { SupabaseAttributeProvenanceRepository } from "../supabase/attributeProvenanceRepository";
import { SupabaseEvidenceItemRepository } from "../supabase/evidenceItemRepository";
import { SupabaseIngredientRepository } from "../supabase/ingredientRepository";
import { SupabaseProvenanceRunRepository } from "../supabase/provenanceRunRepository";
import { SupabaseRecipeRepository } from "../supabase/recipeRepository";
import { SupabaseSourceRecordRepository } from "../supabase/sourceRecordRepository";
import { SupabaseSourceSnapshotRepository } from "../supabase/sourceSnapshotRepository";
import {
  describeMatvaretabellenSeedPlan,
  evaluateDevSeedGuard,
  isMatvaretabellenSourceApproved,
  type DevSeedEnv,
  type DevSeedLogger,
  type DevSeedMode,
  type SeedPlanCounts,
} from "./devSeed";
import { createFixtureIdToUuidMapper } from "./idMapping";
import {
  prepareExampleRecipesSeed,
  seedExampleRecipes,
  type ExampleRecipesSeedRepositories,
  type SeedExampleRecipesResult,
} from "./exampleRecipesSeed";
import { prepareMatvaretabellenTestImport } from "./seedMatvaretabellenTestImport";

/** Antall rader eksempel-delen av seeden VIL skrive (i tillegg til Matvaretabellen-planen). */
export interface ExampleSeedPlanCounts {
  sourceSnapshots: number;
  ingredients: number;
  recipes: number;
  /** Sum oppskriftslinjer (recipe_ingredients-rader). */
  recipeIngredientLines: number;
}

/**
 * Bygger de 7 repositoryene seeden trenger (Matvaretabellen-settet + Recipe) fra ÉN
 * service-role-klient. Klienten kobles til SAMME target som guarden ble evaluert mot (den oppgitte
 * `env`), ikke det `process.env` tilfeldigvis peker på.
 */
export function buildSupabaseExampleSeedRepositories(
  env: DevSeedEnv,
): ExampleRecipesSeedRepositories {
  const client = createSupabaseServerClient({
    url: env.SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL,
    serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
  });
  return {
    sourceRecords: SupabaseSourceRecordRepository.fromSupabaseClient(client),
    sourceSnapshots: SupabaseSourceSnapshotRepository.fromSupabaseClient(client),
    evidence: SupabaseEvidenceItemRepository.fromSupabaseClient(client),
    ingredients: SupabaseIngredientRepository.fromSupabaseClient(client),
    attributeProvenance: SupabaseAttributeProvenanceRepository.fromSupabaseClient(client),
    provenanceRuns: SupabaseProvenanceRunRepository.fromSupabaseClient(client),
    recipes: SupabaseRecipeRepository.fromSupabaseClient(client),
  };
}

export interface RunExampleRecipesDevSeedOptions {
  env: DevSeedEnv;
  /** `--dry-run`-flagg. */
  dryRun?: boolean;
  logger?: DevSeedLogger;
  /** Injiserbar for test (default: ekte Supabase-repos fra service-role-klient). */
  buildRepositories?: (env: DevSeedEnv) => ExampleRecipesSeedRepositories;
}

export interface ExampleRecipesDevSeedRunResult {
  mode: DevSeedMode;
  wrote: boolean;
  plan: ExampleSeedPlanCounts;
  matvaretabellenPlan: SeedPlanCounts;
  reasons: string[];
  warnings: string[];
  seed?: SeedExampleRecipesResult;
}

const consoleLogger: DevSeedLogger = {
  log: (line) => console.log(line),
};

/**
 * Kjører dev-seeden for eksempeloppskriftene: planlegger (alltid), evaluerer barrierene, og skriver
 * KUN i write-modus via de injiserte/Supabase-repositoryene. Logger en tydelig oppsummering.
 */
export async function runExampleRecipesDevSeed(
  options: RunExampleRecipesDevSeedOptions,
): Promise<ExampleRecipesDevSeedRunResult> {
  const logger = options.logger ?? consoleLogger;
  const mapId = createFixtureIdToUuidMapper();

  const prepared = prepareExampleRecipesSeed({ mapId });
  const plan: ExampleSeedPlanCounts = {
    sourceSnapshots: prepared.sourceSnapshots.length,
    ingredients: prepared.ingredients.length,
    recipes: prepared.recipes.length,
    recipeIngredientLines: prepared.recipes.reduce(
      (sum, recipe) => sum + recipe.ingredients.length,
      0,
    ),
  };

  // Matvaretabellen-importen kjøres som del av seeden (FK-mål for demo-oppskriften), så dens
  // godkjenningskrav og plan inngår i beslutningsgrunnlaget.
  const preparedMatvaretabellen = prepareMatvaretabellenTestImport({ mapId });
  const matvaretabellenPlan = describeMatvaretabellenSeedPlan(preparedMatvaretabellen);
  const sourceApproved = isMatvaretabellenSourceApproved(preparedMatvaretabellen.sourceRecord);

  const decision = evaluateDevSeedGuard(options.env, {
    dryRunFlag: options.dryRun,
    sourceApproved,
  });

  logger.log("== Eksempeloppskrifter dev-seed ==");
  logger.log(`Modus: ${decision.mode}`);
  if (decision.targetHost !== undefined) {
    logger.log(
      `Mål (Supabase host): ${decision.targetHost} — KONTROLLÉR at dette er et DEV/test-prosjekt.`,
    );
  }
  for (const warning of decision.warnings) logger.log(`Advarsel: ${warning}`);
  logger.log(
    `Plan eksempeldata (remappet til UUID): SourceSnapshots ${plan.sourceSnapshots}, ` +
      `Ingredients ${plan.ingredients}, Recipes ${plan.recipes} (med ${plan.recipeIngredientLines} linjer).`,
  );
  logger.log(
    `Plan Matvaretabellen-import (kjøres først, idempotent): Ingredients ${matvaretabellenPlan.ingredients}, ` +
      `EvidenceItems ${matvaretabellenPlan.evidence}, AttributeProvenance ${matvaretabellenPlan.attributeProvenance}, ` +
      `SourceSnapshots ${matvaretabellenPlan.sourceSnapshots}.`,
  );
  logger.log(
    "Invarianter: alle oppskrifter/ingredienser er isExampleData=true og ALDRI published; " +
      "hver oppskrift har kilde (snapshot).",
  );

  if (decision.mode === "blocked") {
    logger.log("BLOKKERT – ingenting skrives:");
    for (const reason of decision.reasons) logger.log(`  - ${reason}`);
    return {
      mode: "blocked",
      wrote: false,
      plan,
      matvaretabellenPlan,
      reasons: decision.reasons,
      warnings: decision.warnings,
    };
  }

  if (decision.mode === "dry-run") {
    for (const reason of decision.reasons) logger.log(`  - ${reason}`);
    logger.log(
      "DRY-RUN – ingenting skrives. Sett ALLOW_DEV_SEED=true (og pek på et DEV-prosjekt) for å skrive.",
    );
    return {
      mode: "dry-run",
      wrote: false,
      plan,
      matvaretabellenPlan,
      reasons: decision.reasons,
      warnings: decision.warnings,
    };
  }

  // write-modus
  logger.log("SKRIVER til Supabase (dev) …");
  const repositories = (options.buildRepositories ?? buildSupabaseExampleSeedRepositories)(
    options.env,
  );
  const seed = await seedExampleRecipes(repositories, { mapId });

  if (seed.matvaretabellen !== undefined) {
    logger.log("Matvaretabellen-import per fase (entitet: created/updated/skipped av total):");
    for (const phase of seed.matvaretabellen.persist.phases) {
      logger.log(
        `  - ${phase.entity}: ${phase.created}/${phase.updated}/${phase.skipped} av ${phase.total}`,
      );
    }
  }
  logger.log("Eksempeldata per fase (entitet: created/updated/skipped av total):");
  for (const phase of seed.phases) {
    logger.log(
      `  - ${phase.entity}: ${phase.created}/${phase.updated}/${phase.skipped} av ${phase.total}`,
    );
  }
  logger.log(`Skrevet=${seed.wrote}.`);
  for (const error of seed.errors) logger.log(`  FEIL: ${error}`);

  return {
    mode: "write",
    wrote: seed.wrote,
    plan,
    matvaretabellenPlan,
    reasons: decision.reasons,
    warnings: decision.warnings,
    seed,
  };
}

/**
 * Bygger en Markdown-oppsummering (for GitHub Actions Step Summary) av et dev-seed-resultat.
 * Inneholder INGEN secrets – kun modus, plan-tellinger, per-fase-resultat og ev. feil. Ren funksjon.
 */
export function formatExampleRecipesDevSeedStepSummary(
  result: ExampleRecipesDevSeedRunResult,
): string {
  const lines: string[] = [
    "## Eksempeloppskrifter dev-seed",
    "",
    `- **Modus:** \`${result.mode}\``,
    `- **Mål:** dev/test`,
    `- **Skrevet:** \`${result.wrote}\``,
    "- **Omfang:** de **3 eksempeloppskriftene** (+ kilde-snapshots og eksempelingredienser uten " +
      "Matvaretabellen-motpart, med Matvaretabellen-testimporten som FK-grunnlag). Alt er " +
      "eksempeldata/testdata – ingenting publiseres.",
    "",
    "### Plan eksempeldata (antall rader)",
    "| Entitet | Antall |",
    "| --- | ---: |",
    `| SourceSnapshot | ${result.plan.sourceSnapshots} |`,
    `| Ingredient | ${result.plan.ingredients} |`,
    `| Recipe | ${result.plan.recipes} |`,
    `| Recipe-linjer | ${result.plan.recipeIngredientLines} |`,
    "",
    "### Plan Matvaretabellen-import (kjøres først, idempotent)",
    "| Entitet | Antall |",
    "| --- | ---: |",
    `| SourceRecord | ${result.matvaretabellenPlan.sourceRecord} |`,
    `| SourceSnapshot | ${result.matvaretabellenPlan.sourceSnapshots} |`,
    `| ProvenanceRun | ${result.matvaretabellenPlan.provenanceRun} |`,
    `| Ingredient | ${result.matvaretabellenPlan.ingredients} |`,
    `| EvidenceItem | ${result.matvaretabellenPlan.evidence} |`,
    `| AttributeProvenance | ${result.matvaretabellenPlan.attributeProvenance} |`,
  ];

  const mvtPhases = result.seed?.matvaretabellen?.persist.phases ?? [];
  const examplePhases = result.seed?.phases ?? [];
  if (mvtPhases.length > 0 || examplePhases.length > 0) {
    lines.push(
      "",
      "### Resultat per fase",
      "| Del | Entitet | created | updated | skipped | total |",
    );
    lines.push("| --- | --- | ---: | ---: | ---: | ---: |");
    for (const phase of mvtPhases) {
      lines.push(
        `| Matvaretabellen | ${phase.entity} | ${phase.created} | ${phase.updated} | ${phase.skipped} | ${phase.total} |`,
      );
    }
    for (const phase of examplePhases) {
      lines.push(
        `| Eksempeldata | ${phase.entity} | ${phase.created} | ${phase.updated} | ${phase.skipped} | ${phase.total} |`,
      );
    }
  }

  if (result.reasons.length > 0) {
    lines.push("", "### Begrunnelse");
    for (const reason of result.reasons) lines.push(`- ${reason}`);
  }
  if (result.warnings.length > 0) {
    lines.push("", "### Advarsler");
    for (const warning of result.warnings) lines.push(`- ⚠️ ${warning}`);
  }
  const errors = result.seed?.errors ?? [];
  if (errors.length > 0) {
    lines.push("", "### Feil");
    for (const error of errors) lines.push(`- ❌ ${error}`);
  }

  lines.push("");
  return lines.join("\n");
}
