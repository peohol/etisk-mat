import { describe, it, expect } from "vitest";
import { Recipe } from "@etisk-mat/domain";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { loadFallbackRecipes } from "@/data/pipeline-corpus";
import { loadPipelineReference } from "@/data/published-recipes";
import {
  bridgeDbRecipes,
  recipeFixtureIdCandidate,
  recipeFixtureIdForSlug,
} from "./recipe-id-bridge";

// Samme deterministiske mapping som dev-seeden (ADR 0025/0049): fixture-id → lagrings-UUID.
const toUuid = createFixtureIdToUuidMapper();

/**
 * Simulerer en DB-rad slik dev-seeden (ADR 0133/0144) skriver den: fixture-id-ene remappes til UUID,
 * og den opprinnelige fixture-id-en bevares i `externalId` (`recipes.external_id`).
 */
function asDbRecipe(recipe: Recipe): Recipe {
  return Recipe.parse({
    ...recipe,
    id: toUuid(recipe.id),
    externalId: recipe.id,
    ingredients: recipe.ingredients.map((line) => ({
      ...line,
      ingredientId: toUuid(line.ingredientId),
      ...(line.subRecipeId !== undefined ? { subRecipeId: toUuid(line.subRecipeId) } : {}),
    })),
  });
}

/** Som `asDbRecipe`, men UTEN `externalId` – en eldre rad fra før ADR 0144 (fallback-stien). */
function asLegacyDbRecipe(recipe: Recipe): Recipe {
  const { externalId: _drop, ...rest } = asDbRecipe(recipe);
  return Recipe.parse(rest);
}

describe("recipe-id-bridge", () => {
  // Committet fasit (ADR 0143): det publiserte korpuset fra pipeline-køen (`data/pipeline/`) via den
  // Node-only fallback-loaderen, og ingrediens-utkastene fra den committede referansedataen.
  const fixtureRecipes = loadFallbackRecipes();
  const draftIds = loadPipelineReference().ingredientDrafts.map((draft) => draft.id);

  it("external_id foretrekkes som kandidat, med slug-fallback når den mangler", () => {
    const withExternal = fixtureRecipes[0];
    expect(withExternal).toBeDefined();
    // Med external_id: kandidaten er external_id direkte, uavhengig av slug.
    expect(recipeFixtureIdCandidate({ externalId: "recipe-vilkarlig", slug: "en-slug" })).toBe(
      "recipe-vilkarlig",
    );
    // Uten external_id: faller tilbake til slug-gjettingen (`recipe-${slug}` + unntakskart).
    expect(recipeFixtureIdCandidate({ externalId: undefined, slug: "eggerore" })).toBe(
      recipeFixtureIdForSlug("eggerore"),
    );
  });

  it("slug-fallback matcher fixture-id-en for ALLE publiserte oppskrifter (degraderingssti)", () => {
    // Sikrer at fallback-stien (rader uten external_id) fortsatt brokerer korrekt: en oppskrift som
    // mangler i RECIPE_FIXTURE_ID_OVERRIDES (og ikke er `recipe-${slug}`) ville bommet uten external_id.
    expect(fixtureRecipes.length).toBeGreaterThan(0);
    for (const recipe of fixtureRecipes) {
      expect(recipeFixtureIdForSlug(recipe.slug)).toBe(recipe.id);
    }
  });

  it("broker DB-UUID-er tilbake til fixture-id-er via external_id (round-trip), ingen uverifiserte", () => {
    const dbRecipes = fixtureRecipes.map(asDbRecipe);
    const { recipes, unverified, unmappedIngredientIds } = bridgeDbRecipes(dbRecipes, draftIds);

    expect(unverified).toHaveLength(0);
    // Alle ingrediens-id-ene i korpuset/utkastene skal være kjente → ingen umappede.
    expect(unmappedIngredientIds).toHaveLength(0);
    expect(recipes).toHaveLength(fixtureRecipes.length);

    for (const recipe of recipes) {
      const original = fixtureRecipes.find((candidate) => candidate.slug === recipe.slug);
      expect(original).toBeDefined();
      // recipe.id + alle ingrediens-id-er er tilbake til fixture-form.
      expect(recipe.id).toBe(original?.id);
      expect(recipe.ingredients.map((line) => line.ingredientId)).toEqual(
        original?.ingredients.map((line) => line.ingredientId),
      );
    }
  });

  it("foretrekker external_id selv når slug-gjettingen ville bommet", () => {
    // En rad der `recipe-${slug}` IKKE er fixture-id-en (slug forfinet etterpå), men external_id er
    // korrekt: broen skal bruke external_id og verifisere mot UUID-en – ingen unntakskart nødvendig.
    const sample = fixtureRecipes[0];
    expect(sample).toBeDefined();
    const renamedSlug = Recipe.parse({
      ...(sample as Recipe),
      id: toUuid("recipe-helt-egen-fixture-id"),
      externalId: "recipe-helt-egen-fixture-id",
      slug: "en-forfinet-slug-uten-override",
    });
    const { recipes, unverified } = bridgeDbRecipes([renamedSlug], draftIds);
    expect(unverified).toHaveLength(0);
    expect(recipes[0]?.id).toBe("recipe-helt-egen-fixture-id");
  });

  it("brokerer eldre rader UTEN external_id via slug-fallback (round-trip)", () => {
    const legacy = fixtureRecipes.map(asLegacyDbRecipe);
    const { recipes, unverified, unmappedIngredientIds } = bridgeDbRecipes(legacy, draftIds);

    expect(unverified).toHaveLength(0);
    expect(unmappedIngredientIds).toHaveLength(0);
    expect(recipes).toHaveLength(fixtureRecipes.length);
    for (const recipe of recipes) {
      const original = fixtureRecipes.find((candidate) => candidate.slug === recipe.slug);
      expect(recipe.id).toBe(original?.id);
    }
  });

  it("flagger en oppskrift hvis fixture-id ikke kan verifiseres (degraderer synlig, ikke stille)", () => {
    // En DB-rad med en external_id som IKKE hasher til den (tilfeldige) UUID-en skal flagges som
    // uverifisert – men fortsatt tas med (best-effort) så innholdet vises.
    const sample = fixtureRecipes[0];
    expect(sample).toBeDefined();
    const rogue = Recipe.parse({
      ...(sample as Recipe),
      id: toUuid("recipe-en-helt-annen-id"),
      externalId: "recipe-feil-external-id",
      slug: "ukjent-rett",
    });
    const { recipes, unverified } = bridgeDbRecipes([rogue], draftIds);
    expect(unverified).toHaveLength(1);
    expect(unverified[0]?.slug).toBe("ukjent-rett");
    expect(recipes).toHaveLength(1);
    // Best-effort: external_id-kandidaten beholdes selv om den ikke verifiserte.
    expect(recipes[0]?.id).toBe("recipe-feil-external-id");
  });
});
