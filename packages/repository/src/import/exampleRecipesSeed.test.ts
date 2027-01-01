import { describe, expect, it } from "vitest";
import {
  AttributeProvenance,
  EvidenceItem,
  Ingredient,
  ProvenanceRun,
  Recipe,
  SourceMetadata,
  SourceRecord,
  isUuid,
} from "@etisk-mat/domain";
import { InMemoryRepository } from "../inMemory";
import { createFixtureIdToUuidMapper } from "./idMapping";
import {
  prepareExampleRecipesSeed,
  seedExampleRecipes,
  type ExampleRecipesSeedRepositories,
} from "./exampleRecipesSeed";
import { matvaretabellenImport, matvaretabellenTestSnapshot } from "@etisk-mat/matvaretabellen";

const EXPECTED_RECIPES = 3;
// Alle eksempelingrediensene har nå en Matvaretabellen-motpart (egg → ing-mvt-egg etter
// Wikibooks-importen), så ingen seedes som egne rader.
const EXPECTED_EXAMPLE_INGREDIENTS = 0;
const EXPECTED_RECIPE_SNAPSHOTS = 3;
// Matvaretabellen-importen (kjøres først som FK-grunnlag) – kuratert + auto-hentet korpus
// (ADR 0058/0073), avledet fra importen så innhentingsagenten ikke bryter testen.
const EXPECTED_MVT_INGREDIENTS = matvaretabellenImport.ingredients.length;
// Én kilde per matvare, og én for vitamin A i RE, som er hentet for seg (#846).
const EXPECTED_MVT_SNAPSHOTS = matvaretabellenTestSnapshot.rows.length + 1;

function makeRepos(): ExampleRecipesSeedRepositories {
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

describe("prepareExampleRecipesSeed", () => {
  it("identitets-mapping beholder fixture-id-ene og kanoniserer linjene", () => {
    const prepared = prepareExampleRecipesSeed();
    expect(prepared.recipes).toHaveLength(EXPECTED_RECIPES);
    expect(prepared.sourceSnapshots).toHaveLength(EXPECTED_RECIPE_SNAPSHOTS);
    expect(prepared.recipes.map((recipe) => recipe.id)).toEqual([
      "recipe-eggerore-gulrot",
      "recipe-rod-linsegryte",
      "recipe-mvt-linsegryte",
    ]);
    // Alle linjene peker nå på Matvaretabellen-motparten (delt slug; `ingredients.slug` er unik i
    // databasen), så ingen eksempelingrediens seedes som egen rad.
    expect(prepared.ingredients).toHaveLength(0);
    const eggerore = prepared.recipes[0]!;
    expect(eggerore.ingredients.map((line) => line.ingredientId)).toEqual([
      "ing-mvt-egg",
      "ing-mvt-gulrot",
      "ing-mvt-rapsolje",
    ]);
  });

  it("uuid-mapping remapper alle id-er og referanser konsistent", () => {
    const mapId = createFixtureIdToUuidMapper();
    const prepared = prepareExampleRecipesSeed({ mapId });

    const snapshotIds = new Set(prepared.sourceSnapshots.map((snapshot) => snapshot.id));
    const ingredientIds = new Set(prepared.ingredients.map((ingredient) => ingredient.id));
    const matvaretabellenIds = new Set(
      [
        "ing-mvt-havregryn",
        "ing-mvt-gulrot",
        "ing-mvt-rode-linser",
        "ing-mvt-tofu",
        "ing-mvt-rapsolje",
        "ing-mvt-egg",
      ].map(mapId),
    );

    for (const snapshot of prepared.sourceSnapshots) expect(isUuid(snapshot.id)).toBe(true);
    for (const ingredient of prepared.ingredients) expect(isUuid(ingredient.id)).toBe(true);
    for (const recipe of prepared.recipes) {
      expect(isUuid(recipe.id)).toBe(true);
      expect(snapshotIds.has(recipe.source.id)).toBe(true); // oppskrift → seedet snapshot
      for (const line of recipe.ingredients) {
        expect(isUuid(line.ingredientId)).toBe(true);
        // Linjer peker enten på en seedet eksempelingrediens eller en Matvaretabellen-ingrediens
        // (samme namespace → samme UUID som Matvaretabellen-seeden skriver).
        expect(
          ingredientIds.has(line.ingredientId) || matvaretabellenIds.has(line.ingredientId),
        ).toBe(true);
      }
    }
  });
});

describe("seedExampleRecipes (in-memory)", () => {
  it("seeder Matvaretabellen-grunnlaget + snapshots, ingredienser og oppskrifter", async () => {
    const repos = makeRepos();
    const result = await seedExampleRecipes(repos, { mapId: createFixtureIdToUuidMapper() });

    expect(result.errors).toEqual([]);
    expect(result.wrote).toBe(true);
    expect(result.matvaretabellen?.persist.wrote).toBe(true);

    // Matvaretabellen-import + eksempeldata, side om side.
    expect(await repos.ingredients.list()).toHaveLength(
      EXPECTED_MVT_INGREDIENTS + EXPECTED_EXAMPLE_INGREDIENTS,
    );
    expect(await repos.sourceSnapshots.list()).toHaveLength(
      EXPECTED_MVT_SNAPSHOTS + EXPECTED_RECIPE_SNAPSHOTS,
    );
    expect(await repos.recipes.list()).toHaveLength(EXPECTED_RECIPES);

    // FK-invariant: hver oppskriftslinje peker på en ingrediens som faktisk er seedet.
    const seededIngredientIds = new Set((await repos.ingredients.list()).map((i) => i.id));
    for (const recipe of await repos.recipes.list()) {
      expect(recipe.isExampleData).toBe(true);
      expect(recipe.status).not.toBe("published");
      for (const line of recipe.ingredients) {
        expect(seededIngredientIds.has(line.ingredientId)).toBe(true);
      }
    }
    for (const phase of result.phases) {
      expect(phase.created).toBe(phase.total);
      expect(phase.updated).toBe(0);
    }
  });

  it("er idempotent: ny seeding oppdaterer i stedet for å duplisere", async () => {
    const repos = makeRepos();
    const mapId = createFixtureIdToUuidMapper();
    await seedExampleRecipes(repos, { mapId });
    const second = await seedExampleRecipes(repos, { mapId });

    expect(second.errors).toEqual([]);
    for (const phase of second.phases) {
      expect(phase.created).toBe(0);
      expect(phase.updated).toBe(phase.total);
    }
    expect(await repos.recipes.list()).toHaveLength(EXPECTED_RECIPES);
    expect(await repos.ingredients.list()).toHaveLength(
      EXPECTED_MVT_INGREDIENTS + EXPECTED_EXAMPLE_INGREDIENTS,
    );
    expect(await repos.sourceSnapshots.list()).toHaveLength(
      EXPECTED_MVT_SNAPSHOTS + EXPECTED_RECIPE_SNAPSHOTS,
    );
  });
});
