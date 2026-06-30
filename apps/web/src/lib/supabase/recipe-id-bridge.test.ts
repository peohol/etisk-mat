import { describe, it, expect } from "vitest";
import { Recipe } from "@etisk-mat/domain";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { loadStaticPipelineData } from "@/data/published-recipes";
import { bridgeDbRecipes, recipeFixtureIdForSlug } from "./recipe-id-bridge";

// Samme deterministiske mapping som dev-seeden (ADR 0025/0049): fixture-id → lagrings-UUID.
const toUuid = createFixtureIdToUuidMapper();

/** Simulerer en DB-rad ved å remappe fixture-id-ene til UUID slik dev-seeden (ADR 0133) gjør. */
function asDbRecipe(recipe: Recipe): Recipe {
  return Recipe.parse({
    ...recipe,
    id: toUuid(recipe.id),
    ingredients: recipe.ingredients.map((line) => ({
      ...line,
      ingredientId: toUuid(line.ingredientId),
      ...(line.subRecipeId !== undefined ? { subRecipeId: toUuid(line.subRecipeId) } : {}),
    })),
  });
}

describe("recipe-id-bridge", () => {
  const data = loadStaticPipelineData();
  const draftIds = data.ingredientDrafts.map((draft) => draft.id);

  it("kandidat-fixture-id matcher den faktiske fixture-id-en for ALLE publiserte oppskrifter", () => {
    // Hvis dette feiler, mangler en oppskrift i RECIPE_FIXTURE_ID_OVERRIDES (eller bruker ikke
    // `recipe-${slug}`) – da ville live-broen brokeret den til feil id og mistet overleggene.
    for (const recipe of data.recipes) {
      expect(recipeFixtureIdForSlug(recipe.slug)).toBe(recipe.id);
    }
  });

  it("broker DB-UUID-er tilbake til fixture-id-er (round-trip), ingen uverifiserte", () => {
    const dbRecipes = data.recipes.map(asDbRecipe);
    const { recipes, unverified, unmappedIngredientIds } = bridgeDbRecipes(dbRecipes, draftIds);

    expect(unverified).toHaveLength(0);
    // Alle ingrediens-id-ene i korpuset/utkastene skal være kjente → ingen umappede.
    expect(unmappedIngredientIds).toHaveLength(0);
    expect(recipes).toHaveLength(data.recipes.length);

    for (const recipe of recipes) {
      const original = data.recipes.find((candidate) => candidate.slug === recipe.slug);
      expect(original).toBeDefined();
      // recipe.id + alle ingrediens-id-er er tilbake til fixture-form.
      expect(recipe.id).toBe(original?.id);
      expect(recipe.ingredients.map((line) => line.ingredientId)).toEqual(
        original?.ingredients.map((line) => line.ingredientId),
      );
    }
  });

  it("flagger en oppskrift hvis fixture-id ikke kan verifiseres (degraderer synlig, ikke stille)", () => {
    // En DB-rad med en slug vi ikke har en korrekt kandidat for: kandidaten `recipe-ukjent-rett`
    // hasher ikke til den (tilfeldige) UUID-en, så den skal flagges som uverifisert – men fortsatt
    // tas med (best-effort) så innholdet vises.
    const sample = data.recipes[0];
    expect(sample).toBeDefined();
    const rogue = Recipe.parse({
      ...(sample as Recipe),
      id: toUuid("recipe-en-helt-annen-id"),
      slug: "ukjent-rett",
    });
    const { recipes, unverified } = bridgeDbRecipes([rogue], draftIds);
    expect(unverified).toHaveLength(1);
    expect(unverified[0]?.slug).toBe("ukjent-rett");
    expect(recipes).toHaveLength(1);
    expect(recipes[0]?.id).toBe("recipe-ukjent-rett");
  });
});
