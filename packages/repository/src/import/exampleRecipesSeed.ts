// Seed-/forberedelsesfunksjon for eksempeloppskriftene (ADR 0049).
//
// Brukervurderinger (`user_ratings`) og favoritter har FK mot `recipes`, så eksempeloppskriftene
// må finnes som rader i databasen før innloggede brukere kan vurdere/favorisere dem. Denne modulen
// bygger de validerte domeneobjektene fra `@etisk-mat/example-data` (samme objekter web-appen
// viser), remapper alle id-er + referanser til deterministiske UUID-er (UUIDv5, samme namespace som
// Matvaretabellen-seeden – se ./idMapping), og skriver dem via injiserte repository-porter i
// FK-trygg rekkefølge. Ingen nettverkskall her; all skriving går via de oppgitte repositoryene
// (in-memory i enhetstest, `pg`-backede i integrasjonstest, Supabase i dev-seeden).
//
// Demo-oppskriften «Rød linsegryte med tofu og gulrot» refererer Matvaretabellen-ingrediensene
// (`ing-mvt-*`). Seeden kjører derfor den eksisterende Matvaretabellen-testimporten FØRST
// (idempotent upsert med samme deterministiske id-er), slik at FK-målene alltid finnes uavhengig
// av om Matvaretabellen-seeden er kjørt fra før.
//
// Ingrediens-identitet: `ingredients.slug` er unik i databasen, og eksempelingrediensene deler
// bevisst slug med de importerte Matvaretabellen-ingrediensene (gulrot/rapsolje/…) slik at
// oppskriftslenker lander på de live ingredienssidene. Linjer som har en Matvaretabellen-motpart
// seedes derfor MOT den importerte ingrediensen (`exampleIngredientIdToMatvaretabellenId`); kun
// eksempelingredienser uten motpart (egg) seedes som egne rader.

import { Ingredient, Recipe, SourceMetadata } from "@etisk-mat/domain";
import {
  exampleIngredientIdToMatvaretabellenId,
  exampleIngredients,
  exampleRecipes,
  sourcedDemoRecipe,
} from "@etisk-mat/example-data";
import type { Repository } from "../types";
import { identityIdMapper, type IdMapper } from "./idMapping";
import { persistPhase, type SeedPhaseResult } from "./matvaretabellen";
import {
  seedMatvaretabellenTestImport,
  type MatvaretabellenSeedRepositories,
  type SeedMatvaretabellenResult,
} from "./seedMatvaretabellenTestImport";

// --- Forberedelse (ren; ingen I/O) ---

/** Kanonisk fixture-id for en oppskriftslinje: Matvaretabellen-motparten der den finnes. */
function canonicalIngredientFixtureId(id: string): string {
  return exampleIngredientIdToMatvaretabellenId[id] ?? id;
}

/** Ferdig forberedte, (eventuelt) remappede eksempeldata klare for skriving. */
export interface PreparedExampleRecipesSeed {
  /** Kilde-snapshots for oppskriftene (én per demo-kilde; FK-mål for `recipes.source_snapshot_id`). */
  sourceSnapshots: SourceMetadata[];
  /** Eksempelingredienser UTEN Matvaretabellen-motpart (kun disse seedes som egne rader). */
  ingredients: Ingredient[];
  /** Alle tre eksempeloppskriftene (to enkle + den faktabaserte demoen). */
  recipes: Recipe[];
}

export interface PrepareExampleRecipesOptions {
  /** Map hver fixture-id (entitets-id-er + referanser) til en lagrings-id. Standard: identitet. */
  mapId?: IdMapper;
}

/**
 * Bygger og (eventuelt) remapper hele eksempel-settet UTEN å skrive noe. Ren funksjon – ingen
 * nettverk, ingen DB. Oppskriftslinjene kanoniseres til Matvaretabellen-motparten der den finnes,
 * og ALT remappes med SAMME mapper, slik at referansene treffer radene Matvaretabellen-importen
 * skriver.
 */
export function prepareExampleRecipesSeed(
  options: PrepareExampleRecipesOptions = {},
): PreparedExampleRecipesSeed {
  const mapId = options.mapId ?? identityIdMapper;
  const allRecipes = [...exampleRecipes, sourcedDemoRecipe];

  const snapshotsById = new Map<string, SourceMetadata>();
  for (const recipe of allRecipes) {
    const mappedId = mapId(recipe.source.id);
    if (!snapshotsById.has(mappedId)) {
      snapshotsById.set(mappedId, SourceMetadata.parse({ ...recipe.source, id: mappedId }));
    }
  }

  const ingredients = exampleIngredients
    .filter((ingredient) => !(ingredient.id in exampleIngredientIdToMatvaretabellenId))
    .map((ingredient) =>
      Ingredient.parse({
        ...ingredient,
        id: mapId(ingredient.id),
        evidenceIds: ingredient.evidenceIds.map(mapId),
      }),
    );

  const recipes = allRecipes.map((recipe) =>
    Recipe.parse({
      ...recipe,
      id: mapId(recipe.id),
      source: { ...recipe.source, id: mapId(recipe.source.id) },
      ingredients: recipe.ingredients.map((line) => ({
        ...line,
        ingredientId: mapId(canonicalIngredientFixtureId(line.ingredientId)),
      })),
      // Oppskriftsskårer persisteres ikke i denne fasen (jf. SupabaseRecipeRepository).
      scores: [],
    }),
  );

  return { sourceSnapshots: [...snapshotsById.values()], ingredients, recipes };
}

// --- Seeding (skriver via injiserte repositoryer) ---

/** Repositoryene seed-funksjonen trenger: Matvaretabellen-settet + oppskrifter. */
export interface ExampleRecipesSeedRepositories extends MatvaretabellenSeedRepositories {
  recipes: Repository<Recipe>;
}

export type ExampleSeedEntityKind = "sourceSnapshot" | "ingredient" | "recipe";

export interface SeedExampleRecipesResult {
  prepared: PreparedExampleRecipesSeed;
  /** Resultatet av den forutgående Matvaretabellen-importen (FK-mål for demo-oppskriften). */
  matvaretabellen?: SeedMatvaretabellenResult;
  /** Eksempel-fasene i skriverekkefølge (snapshots → ingredienser → oppskrifter). */
  phases: SeedPhaseResult<ExampleSeedEntityKind>[];
  /** Invariant-/valideringsfeil (tom = alt OK). Ved feil skrives ingen eksempeldata. */
  errors: string[];
  /** True bare hvis eksempel-fasene faktisk ble skrevet uten feil. */
  wrote: boolean;
}

/** Invarianter for eksempeldata: merket som eksempel, aldri publisert, ingen dangling referanser. */
function collectInvariantErrors(
  prepared: PreparedExampleRecipesSeed,
  matvaretabellenIngredientIds: ReadonlySet<string>,
): string[] {
  const errors: string[] = [];
  const snapshotIds = new Set(prepared.sourceSnapshots.map((snapshot) => snapshot.id));
  const ingredientIds = new Set(prepared.ingredients.map((ingredient) => ingredient.id));

  for (const ingredient of prepared.ingredients) {
    if (!ingredient.isExampleData) {
      errors.push(
        `Ingrediens "${ingredient.id}" mangler isExampleData=true (krav for eksempel-seed).`,
      );
    }
    if (ingredient.status === "published") {
      errors.push(`Ingrediens "${ingredient.id}" er published; eksempeldata skal ikke publiseres.`);
    }
  }
  for (const recipe of prepared.recipes) {
    if (!recipe.isExampleData) {
      errors.push(`Oppskrift "${recipe.id}" mangler isExampleData=true (krav for eksempel-seed).`);
    }
    if (recipe.status === "published") {
      errors.push(`Oppskrift "${recipe.id}" er published; eksempeldata skal ikke publiseres.`);
    }
    if (!snapshotIds.has(recipe.source.id)) {
      errors.push(
        `Oppskrift "${recipe.id}" refererer kilde-snapshot "${recipe.source.id}" som ikke seedes.`,
      );
    }
    // Linjene må peke på en ingrediens som finnes etter seeding: enten en eksempelingrediens
    // eller en Matvaretabellen-ingrediens (hard FK i Supabase; sjekkes her så in-memory/dry-run
    // også fanger remapping-feil).
    for (const line of recipe.ingredients) {
      if (
        !ingredientIds.has(line.ingredientId) &&
        !matvaretabellenIngredientIds.has(line.ingredientId)
      ) {
        errors.push(
          `Oppskrift "${recipe.id}" refererer ingrediens "${line.ingredientId}" som verken er ` +
            "eksempelingrediens eller Matvaretabellen-ingrediens.",
        );
      }
    }
  }
  return errors;
}

/**
 * Seeder eksempeloppskriftene: kjører Matvaretabellen-testimporten først (FK-mål; idempotent),
 * og skriver deretter kilde-snapshots → eksempelingredienser → oppskrifter med `upsert`
 * (re-kjøring oppdaterer samme rader). Ved invariant-/importfeil skrives ingen eksempeldata.
 */
export async function seedExampleRecipes(
  repositories: ExampleRecipesSeedRepositories,
  options: PrepareExampleRecipesOptions = {},
): Promise<SeedExampleRecipesResult> {
  const mapId = options.mapId ?? identityIdMapper;
  const prepared = prepareExampleRecipesSeed({ mapId });

  // 1) Matvaretabellen-importen (idempotent). Demo-oppskriftens ing-mvt-*-linjer refererer disse.
  const matvaretabellen = await seedMatvaretabellenTestImport(repositories, { mapId });
  const matvaretabellenIngredientIds = new Set(
    matvaretabellen.prepared.importData.ingredients.map((ingredient) => ingredient.id),
  );

  const errors = [
    ...matvaretabellen.persist.errors,
    ...collectInvariantErrors(prepared, matvaretabellenIngredientIds),
  ];
  if (errors.length > 0) {
    return { prepared, matvaretabellen, phases: [], errors, wrote: false };
  }

  // 2) Eksempel-fasene i FK-trygg rekkefølge.
  const phases: SeedPhaseResult<ExampleSeedEntityKind>[] = [
    await persistPhase(
      "sourceSnapshot",
      prepared.sourceSnapshots,
      repositories.sourceSnapshots,
      true,
    ),
    await persistPhase("ingredient", prepared.ingredients, repositories.ingredients, true),
    await persistPhase("recipe", prepared.recipes, repositories.recipes, true),
  ];

  return { prepared, matvaretabellen, phases, errors: [], wrote: true };
}
