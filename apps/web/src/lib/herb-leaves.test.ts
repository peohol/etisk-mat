import { describe, expect, it } from "vitest";
import { Recipe } from "@etisk-mat/domain";
import aubergine from "../../../../data/pipeline/recipes/recipe-auberginepanne-med-kikerter-og-brokkoli.json";
import halibut from "../../../../data/pipeline/recipes/recipe-ovnsbakt-kveite-med-sitron-og-timian.json";
import saffronRice from "../../../../data/pipeline/recipes/recipe-kylling-med-safranris-paprika-og-erter.json";
import { pipelineRecipeView, recipeUnresolvedWeightLines } from "./recipe-data";

describe("urter oppgitt i blader (#957)", () => {
  const recipe = Recipe.parse(aubergine.recipe);
  const view = pipelineRecipeView(recipe);

  it("vises med antallet, regnes ikke med, og leseren får vite det", () => {
    const basil = view.ingredients.find((line) => line.ingredientId === "ing-mvt-basilikum");
    expect(JSON.stringify(basil)).toContain("blad");
    expect(view.weightMissingIngredients).not.toContain("Basilikum");
    expect(view.uncountedIngredients).toEqual([
      { names: ["Basilikum"], reason: "fordi mengden er oppgitt i blader" },
    ]);
    const without = recipe.ingredients.filter((line) => line.ingredientId !== "ing-mvt-basilikum");
    const values = (item: typeof view) =>
      item.scores.map(({ dimension, value }) => [dimension, value]);
    expect(values(view)).toEqual(values(pipelineRecipeView({ ...recipe, ingredients: without })));
  });

  it("linjen må fortsatt slippes gjennom av en regel før retten er publiseringsklar", () => {
    expect(recipeUnresolvedWeightLines(recipe)).toContainEqual(
      expect.objectContaining({ ingredientId: "ing-mvt-basilikum", uncounted: "herb_leaves" }),
    );
  });
});

describe("timiankvister og safrantråder (#1140)", () => {
  it.each([
    [halibut, "Timian", "fordi mengden er oppgitt i kvister", "herb_sprigs"],
    [saffronRice, "Safran", "fordi mengden er oppgitt i tråder", "spice_threads"],
  ])(
    "%# vises med antallet, og leseren får vite at de ikke er regnet med",
    (file, name, reason, uncounted) => {
      const recipe = Recipe.parse(file.recipe);
      const view = pipelineRecipeView(recipe);
      expect(view.weightMissingIngredients).not.toContain(name);
      expect(view.uncountedIngredients).toContainEqual({ names: [name], reason });
      expect(recipeUnresolvedWeightLines(recipe)).toContainEqual(
        expect.objectContaining({ uncounted }),
      );
    },
  );
});
