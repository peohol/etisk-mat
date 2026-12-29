import { describe, expect, it } from "vitest";
import { Recipe } from "@etisk-mat/domain";
import aubergine from "../../../../data/pipeline/recipes/recipe-auberginepanne-med-kikerter-og-brokkoli.json";
import { pipelineRecipeView, recipeUnresolvedWeightLines } from "./recipe-data";

describe("urter oppgitt i blader (#957)", () => {
  const recipe = Recipe.parse(aubergine.recipe);
  const view = pipelineRecipeView(recipe);

  it("vises med antallet, regnes ikke med, og leseren får vite det", () => {
    const basil = view.ingredients.find((line) => line.ingredientId === "ing-mvt-basilikum");
    expect(JSON.stringify(basil)).toContain("blad");
    expect(view.weightMissingIngredients).not.toContain("Basilikum");
    expect(view.herbLeafIngredients).toEqual(["Basilikum"]);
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
