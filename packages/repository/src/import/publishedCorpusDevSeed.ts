// Guarded dev-seed for det PUBLISERTE korpuset (oppskrifter + ingredienser) – ADR 0133.
//
// Gjør det MULIG og TRYGT å skrive HELE det publiserte korpuset (alle publiserte oppskrifter +
// pipeline-ingrediens-utkast + kilde-records/snapshots, med Matvaretabellen-korpuset som FK-grunnlag)
// til et Supabase **dev/test**-prosjekt. Gjenbruker NØYAKTIG samme sikkerhetsbarrierer som de andre
// dev-seedene (`evaluateDevSeedGuard`): standard er dry-run, skriving krever `ALLOW_DEV_SEED=true` +
// Supabase-env + ikke produksjon. Siden korpuset bygger på Matvaretabellen-importen, gjelder dens
// godkjenningskrav også her.
//
// Logikken er ren og testbar uten live Supabase: repo-byggeren OG innlesingen fra disk er injiserbare.
// Datahullene måles av nettappen og sendes inn (`loadDataGaps`), så seeden følger samme regel som «Gjør synlig».
// Kommandoen bor derfor i apps/web/scripts/seedPublishedCorpus.ts.
// Se runbook: docs/runbooks/seed-published-corpus-dev.md.

import {
  describeMatvaretabellenSeedPlan,
  evaluateDevSeedGuard,
  isMatvaretabellenSourceApproved,
  type DevSeedEnv,
  type DevSeedLogger,
  type DevSeedMode,
  type SeedPlanCounts,
} from "./devSeed";
import {
  buildSupabaseExampleSeedRepositories,
  type RunExampleRecipesDevSeedOptions,
} from "./exampleRecipesDevSeed";
import { createFixtureIdToUuidMapper } from "./idMapping";
import {
  holdBackDataGaps,
  loadLiveCatalogAllowlist,
  loadPipelineCorpus,
  preparePublishedCorpusSeed,
  seedPublishedCorpus,
  type LoadRecipeDataGaps,
  type PublishedCorpusSeedRepositories,
  type RawPipelineCorpus,
  type SeedPublishedCorpusResult,
  type SkippedCatalogRecipe,
} from "./publishedCorpusSeed";
import { prepareMatvaretabellenTestImport } from "./seedMatvaretabellenTestImport";

/** Antall rader korpus-delen av seeden VIL skrive (i tillegg til Matvaretabellen-planen). */
export interface PublishedCorpusPlanCounts {
  sourceRecords: number;
  sourceSnapshots: number;
  ingredientDrafts: number;
  recipes: number;
  /** Sum oppskriftslinjer (recipe_ingredients-rader). */
  recipeIngredientLines: number;
}

export interface RunPublishedCorpusDevSeedOptions {
  env: DevSeedEnv;
  /** `--dry-run`-flagg. */
  dryRun?: boolean;
  logger?: DevSeedLogger;
  /** Injiserbar for test (default: ekte Supabase-repos fra service-role-klient). */
  buildRepositories?: RunExampleRecipesDevSeedOptions["buildRepositories"];
  /** Injiserbar for test (default: les pipeline-køen fra disk). */
  loadRaw?: () => RawPipelineCorpus;
  /**
   * Injiserbar for test (default: les live-katalog-allowlisten fra disk, ADR 0157). Styrer HVILKE
   * publiserte oppskrifter som faktisk projiseres til den offentlige katalogen.
   */
  loadAllowlist?: () => ReadonlySet<string>;
  /** Påkrevd, så ingen kan kjøre seeden uten å sjekke datahullene (ADR 0190). */
  loadDataGaps: LoadRecipeDataGaps;
}

export interface PublishedCorpusDevSeedRunResult {
  mode: DevSeedMode;
  wrote: boolean;
  plan: PublishedCorpusPlanCounts;
  matvaretabellenPlan: SeedPlanCounts;
  reasons: string[];
  warnings: string[];
  /** Oppskriftene på allowlisten som ikke skrives, med grunnen. Er de alt synlige, står de urørt. */
  skipped: SkippedCatalogRecipe[];
  seed?: SeedPublishedCorpusResult;
}

const SKIPPED_NOTE =
  "Skrives ikke. Er oppskriften synlig fra før, blir versjonen som vises, stående:";

const consoleLogger: DevSeedLogger = {
  log: (line) => console.log(line),
};

/**
 * Kjører dev-seeden for det publiserte korpuset: planlegger (alltid), evaluerer barrierene, og
 * skriver KUN i write-modus via de injiserte/Supabase-repositoryene. Logger en tydelig oppsummering.
 */
export async function runPublishedCorpusDevSeed(
  options: RunPublishedCorpusDevSeedOptions,
): Promise<PublishedCorpusDevSeedRunResult> {
  const logger = options.logger ?? consoleLogger;
  const mapId = createFixtureIdToUuidMapper();
  const loadRaw = options.loadRaw ?? (() => loadPipelineCorpus());
  const loadAllowlist = options.loadAllowlist ?? (() => loadLiveCatalogAllowlist());

  const allowlist = loadAllowlist();
  const { raw, skipped } = await holdBackDataGaps(loadRaw(), allowlist, options.loadDataGaps);
  const prepared = preparePublishedCorpusSeed(raw, { mapId, allowlist });
  const plan: PublishedCorpusPlanCounts = {
    sourceRecords: prepared.sourceRecords.length,
    sourceSnapshots: prepared.sourceSnapshots.length,
    ingredientDrafts: prepared.ingredientDrafts.length,
    recipes: prepared.recipes.length,
    recipeIngredientLines: prepared.recipes.reduce(
      (sum, recipe) => sum + recipe.ingredients.length,
      0,
    ),
  };

  // Matvaretabellen-importen kjøres som del av seeden (FK-grunnlag), så dens godkjenningskrav og
  // plan inngår i beslutningsgrunnlaget.
  const preparedMatvaretabellen = prepareMatvaretabellenTestImport({ mapId });
  const matvaretabellenPlan = describeMatvaretabellenSeedPlan(preparedMatvaretabellen);
  const sourceApproved = isMatvaretabellenSourceApproved(preparedMatvaretabellen.sourceRecord);

  const decision = evaluateDevSeedGuard(options.env, {
    dryRunFlag: options.dryRun,
    sourceApproved,
  });

  logger.log("== Publisert korpus dev-seed ==");
  logger.log(`Modus: ${decision.mode}`);
  if (decision.targetHost !== undefined) {
    logger.log(
      `Mål (Supabase host): ${decision.targetHost} — KONTROLLÉR at dette er et DEV/test-prosjekt.`,
    );
  }
  for (const warning of decision.warnings) logger.log(`Advarsel: ${warning}`);
  logger.log(
    `Plan publisert korpus (remappet til UUID): SourceRecords ${plan.sourceRecords}, ` +
      `SourceSnapshots ${plan.sourceSnapshots}, IngredientDrafts ${plan.ingredientDrafts}, ` +
      `Recipes ${plan.recipes} (med ${plan.recipeIngredientLines} linjer).`,
  );
  logger.log(
    `Plan Matvaretabellen-import (kjøres først, idempotent): Ingredients ${matvaretabellenPlan.ingredients}, ` +
      `EvidenceItems ${matvaretabellenPlan.evidence}, AttributeProvenance ${matvaretabellenPlan.attributeProvenance}, ` +
      `SourceSnapshots ${matvaretabellenPlan.sourceSnapshots}.`,
  );
  logger.log(
    `Live-katalog-allowlist (ADR 0157): ${allowlist.size} godkjente oppskrift-id-er → ` +
      `${plan.recipes} oppskrifter projiseres til den offentlige katalogen ` +
      "(publiserte oppskrifter i køen uten godkjenning hoppes over).",
  );
  if (skipped.length > 0) {
    logger.log(`Hoppet over ${skipped.length} oppskrift(er) på allowlisten. ${SKIPPED_NOTE}`);
    for (const { title, reason } of skipped) logger.log(`  - ${title}: ${reason}`);
  }
  logger.log(
    "Invarianter: oppskrifter er published + isExampleData=false + har kilde-snapshot; " +
      "hver linje peker på en seedet ingrediens (Matvaretabellen-korpus eller pipeline-utkast).",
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
      skipped,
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
      skipped,
    };
  }

  // write-modus
  logger.log("SKRIVER til Supabase (dev) …");
  const repositories = (options.buildRepositories ?? buildSupabaseExampleSeedRepositories)(
    options.env,
  ) as PublishedCorpusSeedRepositories;
  const seed = await seedPublishedCorpus(repositories, { mapId, raw, allowlist });

  if (seed.matvaretabellen !== undefined) {
    logger.log("Matvaretabellen-import per fase (entitet: created/updated/skipped av total):");
    for (const phase of seed.matvaretabellen.persist.phases) {
      logger.log(
        `  - ${phase.entity}: ${phase.created}/${phase.updated}/${phase.skipped} av ${phase.total}`,
      );
    }
  }
  logger.log("Publisert korpus per fase (entitet: created/updated/skipped av total):");
  for (const phase of seed.phases) {
    logger.log(
      `  - ${phase.entity}: ${phase.created}/${phase.updated}/${phase.skipped} av ${phase.total}`,
    );
  }
  if (seed.recipesRemoved > 0) {
    logger.log(
      `Avstemming (ADR 0157): slettet ${seed.recipesRemoved} oppskrift(er) som ikke lenger står ` +
        "på live-katalog-allowlisten.",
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
    skipped,
    seed,
  };
}

/**
 * Bygger en Markdown-oppsummering (for GitHub Actions Step Summary) av et dev-seed-resultat.
 * Inneholder INGEN secrets – kun modus, plan-tellinger, per-fase-resultat og ev. feil. Ren funksjon.
 */
export function formatPublishedCorpusDevSeedStepSummary(
  result: PublishedCorpusDevSeedRunResult,
): string {
  const lines: string[] = [
    "## Publisert korpus dev-seed",
    "",
    `- **Modus:** \`${result.mode}\``,
    `- **Mål:** dev/test`,
    `- **Skrevet:** \`${result.wrote}\``,
    "- **Omfang:** HELE det publiserte korpuset (alle publiserte oppskrifter + pipeline-ingrediens-" +
      "utkast + kilde-records/snapshots), med Matvaretabellen-korpuset som FK-grunnlag. Ekte, " +
      "publiserte data – ikke eksempeldata.",
    "",
    "### Plan publisert korpus (antall rader)",
    "| Entitet | Antall |",
    "| --- | ---: |",
    `| SourceRecord | ${result.plan.sourceRecords} |`,
    `| SourceSnapshot | ${result.plan.sourceSnapshots} |`,
    `| Ingredient-utkast | ${result.plan.ingredientDrafts} |`,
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

  if (result.skipped.length > 0) {
    lines.push("", `### Hoppet over (${result.skipped.length})`, SKIPPED_NOTE, "");
    for (const { title, reason } of result.skipped) lines.push(`- **${title}:** ${reason}`);
  }

  const mvtPhases = result.seed?.matvaretabellen?.persist.phases ?? [];
  const corpusPhases = result.seed?.phases ?? [];
  if (mvtPhases.length > 0 || corpusPhases.length > 0) {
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
    for (const phase of corpusPhases) {
      lines.push(
        `| Publisert korpus | ${phase.entity} | ${phase.created} | ${phase.updated} | ${phase.skipped} | ${phase.total} |`,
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
