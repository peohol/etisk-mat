import { describe, expect, it } from "vitest";
import {
  AttributeProvenance,
  EvidenceItem,
  Ingredient,
  ProvenanceRun,
  Recipe,
  SourceMetadata,
  SourceRecord,
} from "@etisk-mat/domain";
import { InMemoryRepository } from "../inMemory";
import type { DevSeedEnv } from "./devSeed";
import {
  formatExampleRecipesDevSeedStepSummary,
  runExampleRecipesDevSeed,
} from "./exampleRecipesDevSeed";
import type { ExampleRecipesSeedRepositories } from "./exampleRecipesSeed";
import { matvaretabellenImport, matvaretabellenTestSnapshot } from "@etisk-mat/matvaretabellen";

const EXPECTED_RECIPES = 3;
// Matvaretabellen-korpuset (avledet, så innhentingsagenten ikke bryter testen). Alle
// eksempelingrediensene har nå en motpart (egg → ing-mvt-egg), så ingen seedes som egne rader.
const EXPECTED_EXAMPLE_INGREDIENTS = 0;
const EXPECTED_RECIPE_SNAPSHOTS = 3; // 3 oppskriftskilder
const EXPECTED_TOTAL_INGREDIENTS =
  matvaretabellenImport.ingredients.length + EXPECTED_EXAMPLE_INGREDIENTS;
// Én kilde per matvare, og én for vitamin A i RE, som er hentet for seg (#846).
const EXPECTED_TOTAL_SNAPSHOTS =
  matvaretabellenTestSnapshot.rows.length + 1 + EXPECTED_RECIPE_SNAPSHOTS;

/** Et komplett, gyldig write-miljø (peker på et tydelig dev-prosjekt). */
const WRITE_ENV: DevSeedEnv = {
  ALLOW_DEV_SEED: "true",
  NODE_ENV: "development",
  SUPABASE_URL: "https://dev-project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
};

function makeInMemoryRepos(): ExampleRecipesSeedRepositories {
  return {
    ingredients: new InMemoryRepository(Ingredient, { name: "Ingredient" }),
    evidence: new InMemoryRepository(EvidenceItem, { name: "EvidenceItem" }),
    attributeProvenance: new InMemoryRepository(AttributeProvenance, {
      name: "AttributeProvenance",
    }),
    sourceRecords: new InMemoryRepository(SourceRecord, { name: "SourceRecord" }),
    provenanceRuns: new InMemoryRepository(ProvenanceRun, { name: "ProvenanceRun" }),
    sourceSnapshots: new InMemoryRepository(SourceMetadata, { name: "SourceSnapshot" }),
    recipes: new InMemoryRepository(Recipe, { name: "Recipe" }),
  };
}

/** Repo-bygger som feiler hvis den kalles (verifiserer at write-fasen IKKE nås). */
function throwingBuilder(): ExampleRecipesSeedRepositories {
  throw new Error("buildRepositories skal ikke kalles i dry-run/blocked");
}

describe("runExampleRecipesDevSeed", () => {
  it("dry-run som standard: skriver ingenting, bygger ingen repos", async () => {
    const result = await runExampleRecipesDevSeed({
      env: {},
      logger: { log: () => {} },
      buildRepositories: throwingBuilder,
    });
    expect(result.mode).toBe("dry-run");
    expect(result.wrote).toBe(false);
    expect(result.plan.recipes).toBe(EXPECTED_RECIPES);
    // Alle eksempelingrediensene har nå en Matvaretabellen-motpart (egg → ing-mvt-egg), så ingen
    // seedes som egne rader.
    expect(result.plan.ingredients).toBe(0);
    expect(result.plan.sourceSnapshots).toBe(3);
    expect(result.plan.recipeIngredientLines).toBe(10);
  });

  it("blokkerer i production uten å bygge repos", async () => {
    const result = await runExampleRecipesDevSeed({
      env: { ...WRITE_ENV, NODE_ENV: "production" },
      logger: { log: () => {} },
      buildRepositories: throwingBuilder,
    });
    expect(result.mode).toBe("blocked");
    expect(result.wrote).toBe(false);
  });

  it("write-modus seeder oppskriftene via injiserte (in-memory) repos – alt eksempeldata, intet published", async () => {
    const repos = makeInMemoryRepos();
    const result = await runExampleRecipesDevSeed({
      env: WRITE_ENV,
      logger: { log: () => {} },
      buildRepositories: () => repos,
    });

    expect(result.mode).toBe("write");
    expect(result.wrote).toBe(true);
    expect(result.seed?.errors).toEqual([]);

    expect(await repos.recipes.list()).toHaveLength(EXPECTED_RECIPES);
    expect(await repos.ingredients.list()).toHaveLength(EXPECTED_TOTAL_INGREDIENTS);
    expect(await repos.sourceSnapshots.list()).toHaveLength(EXPECTED_TOTAL_SNAPSHOTS);

    for (const recipe of await repos.recipes.list()) {
      expect(recipe.isExampleData).toBe(true);
      expect(recipe.status).not.toBe("published");
    }
  });

  it("gir den guardede env-en videre til repo-byggeren (ikke process.env)", async () => {
    const repos = makeInMemoryRepos();
    let receivedEnv: DevSeedEnv | undefined;
    await runExampleRecipesDevSeed({
      env: WRITE_ENV,
      logger: { log: () => {} },
      buildRepositories: (env) => {
        receivedEnv = env;
        return repos;
      },
    });
    expect(receivedEnv).toBe(WRITE_ENV);
  });

  it("write-modus er idempotent (ny kjøring oppdaterer, dupliserer ikke)", async () => {
    const repos = makeInMemoryRepos();
    await runExampleRecipesDevSeed({
      env: WRITE_ENV,
      logger: { log: () => {} },
      buildRepositories: () => repos,
    });
    const second = await runExampleRecipesDevSeed({
      env: WRITE_ENV,
      logger: { log: () => {} },
      buildRepositories: () => repos,
    });
    expect(second.wrote).toBe(true);
    for (const phase of second.seed?.phases ?? []) {
      expect(phase.created).toBe(0);
      expect(phase.updated).toBe(phase.total);
    }
    expect(await repos.recipes.list()).toHaveLength(EXPECTED_RECIPES);
    expect(await repos.ingredients.list()).toHaveLength(EXPECTED_TOTAL_INGREDIENTS);
  });
});

describe("formatExampleRecipesDevSeedStepSummary", () => {
  it("dry-run: viser modus og plan-tellinger, men ingen fase-tabell", async () => {
    const result = await runExampleRecipesDevSeed({
      env: {},
      logger: { log: () => {} },
      buildRepositories: throwingBuilder,
    });
    const summary = formatExampleRecipesDevSeedStepSummary(result);
    expect(summary).toContain("## Eksempeloppskrifter dev-seed");
    expect(summary).toContain("`dry-run`");
    expect(summary).toContain("3 eksempeloppskriftene");
    expect(summary).toContain(`| Recipe | ${EXPECTED_RECIPES} |`);
    expect(summary).not.toContain("Resultat per fase");
  });

  it("write: inkluderer per-fase created/updated/skipped-tabell for begge deler", async () => {
    const repos = makeInMemoryRepos();
    const result = await runExampleRecipesDevSeed({
      env: WRITE_ENV,
      logger: { log: () => {} },
      buildRepositories: () => repos,
    });
    const summary = formatExampleRecipesDevSeedStepSummary(result);
    expect(summary).toContain("`write`");
    expect(summary).toContain("### Resultat per fase");
    expect(summary).toContain("| Eksempeldata | recipe |");
    expect(summary).toContain("| Matvaretabellen | ingredient |");
  });
});
