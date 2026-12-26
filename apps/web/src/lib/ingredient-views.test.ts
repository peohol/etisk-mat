import { describe, expect, it, vi } from "vitest";
import { SEED_PRICE_EXPANSION } from "@etisk-mat/public-data";
import type { IngredientDisplayOverride, Recipe } from "@etisk-mat/domain";
import { loadFallbackRecipes } from "@/data/pipeline-corpus";
import { pipelineRecipeView } from "./recipe-data";

vi.mock("server-only", () => ({}));
const { ingredientMeta } = await import("./shopping-list/shopping-list");
const { recipeAllergens } = await import("./search-data");

const recipe = (slug: string): Recipe => loadFallbackRecipes().find((r) => r.slug === slug)!;
const viewWith = (slug: string, overrides: IngredientDisplayOverride[] = []) =>
  pipelineRecipeView(
    recipe(slug),
    ...([undefined, undefined, undefined, undefined, undefined, undefined] as const),
    new Map(overrides.map((override) => [override.ingredientId, override])),
  );

const scoreValues = (view: ReturnType<typeof viewWith>) =>
  view.scores.map((score) => [score.dimension, score.value]);

const MELON = { ingredientId: "ing-mvt-vannmelon", category: "frukt" } as const;
const GREEK_SALAD = "gresk-salat-med-vannmelon-og-feta";

describe("oppskrift, skåring og handleliste bruker redaktørens navn og kategori (#608)", () => {
  it("vannmelon som frukt teller som frukt i helseskåren, og bare der", () => {
    const before = viewWith(GREEK_SALAD, [{ ...MELON, category: "annet" }]);
    const after = viewWith(GREEK_SALAD, [MELON]);
    const value = (view: typeof before, dimension: string) =>
      view.scores.find((score) => score.dimension === dimension)?.value ?? NaN;
    // Frukt er oppmuntret i kostrådene, «annet» er nøytralt: helseskåren skal opp, ikke ned.
    expect(value(after, "health")).toBeGreaterThan(value(before, "health"));
    expect(value(after, "environment")).toBe(value(before, "environment"));
    expect(value(after, "welfare")).toBe(value(before, "welfare"));
    expect(after.energyPerServingKcal).toBe(before.energyPerServingKcal);
    expect(after.pricePerServingNok).toBe(before.pricePerServingNok);
  });

  it("handlelista viser samme navn og kategori som oppskriften", () => {
    const view = viewWith(GREEK_SALAD, [{ ...MELON, displayName: "Vannmelon uten stein" }]);
    expect(ingredientMeta([view], SEED_PRICE_EXPANSION).get("ing-mvt-vannmelon")).toMatchObject({
      name: "Vannmelon uten stein",
      category: "frukt",
    });
  });

  it("et nytt navn eller en ny kategori skjuler aldri et allergen", () => {
    const renamed = viewWith("speilegg", [
      { ingredientId: "ing-mvt-egg", displayName: "Fra høna", category: "meieri" },
    ]);
    const allergens = recipeAllergens(renamed);
    expect(allergens).toEqual(recipeAllergens(viewWith("speilegg")));
    expect(allergens).toContain("egg");
  });

  it("feta og smør flyttet til en annen kategori er fortsatt melk, animalsk og med dyrevelferd", () => {
    const before = viewWith(GREEK_SALAD);
    const after = viewWith(GREEK_SALAD, [{ ingredientId: "ing-mvt-feta", category: "annet" }]);
    expect(recipeAllergens(after)).toContain("melk");
    expect(scoreValues(after)).toEqual(scoreValues(before));
    expect(after.dietChips).toEqual(before.dietChips);

    const soup = viewWith("gronnsaksuppe", [
      { ingredientId: "ing-mvt-smor", category: "fett_olje" },
    ]);
    expect(recipeAllergens(soup)).toContain("melk");
    expect(soup.dietChips.map((chip) => chip.label)).not.toContain("Vegansk");
    expect(scoreValues(soup)).toEqual(scoreValues(viewWith("gronnsaksuppe")));
  });
});
