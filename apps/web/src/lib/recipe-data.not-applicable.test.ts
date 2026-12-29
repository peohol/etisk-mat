import { gapDimensionKey, Recipe, type RecipeIngredient } from "@etisk-mat/domain";
import { describe, expect, it } from "vitest";
import { loadFallbackRecipes } from "@/data/pipeline-corpus";
import { pipelineRecipeView } from "./recipe-data";

/**
 * Et godkjent «ikke aktuelt» i databasen (ADR 0178) teller som dekket med bidrag 0 på nettstedet (#884):
 * klimasummen er komplett, og energien i de andre linjene skaleres ikke opp. Skårene er uendret.
 */
const tzatziki = loadFallbackRecipes().find((recipe) => recipe.slug === "tzatziki")!;

const view = (recipe: Recipe, closedGaps?: ReadonlySet<string>) =>
  pipelineRecipeView(
    recipe,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    closedGaps,
  );

const scoreValues = (of: ReturnType<typeof view>) =>
  of.scores.map((score) => [score.dimension, score.value, score.confidence]);

describe("«ikke aktuelt» fra databasen i oppskriftsvisningen (#884)", () => {
  it("klima: summen er komplett, og tall og skårer er uendret", () => {
    const before = view(tzatziki);
    // Uten databasens klimabevis er dill den eneste ingrediensen uten klimatall.
    expect(before.climateMissingIngredients).toEqual(["Dill"]);
    expect(before.environmentComplete).toBe(false);
    const after = view(tzatziki, new Set([gapDimensionKey("ing-mvt-dill", "environment")]));
    expect(after.climateMissingIngredients).toEqual([]);
    expect(after.environmentComplete).toBe(true);
    expect(after.environmentRows?.map((row) => row.amountPerServing)).toEqual(
      before.environmentRows?.map((row) => row.amountPerServing),
    );
    expect(scoreValues(after)).toEqual(scoreValues(before));
  });

  it("næring: energien er summen av linjene med tall, ikke skalert opp for resten", () => {
    // Dijonsennep har ingen næringstall i filene.
    const SENNEP = "ing-dijonsennep";
    const grams = (ingredientId: string, quantity: number): RecipeIngredient => ({
      ingredientId,
      displayQuantity: quantity,
      displayUnit: "g",
      canonicalQuantity: quantity,
      canonicalUnit: "g",
      optional: false,
    });
    const recipe = (lines: RecipeIngredient[]) => Recipe.parse({ ...tzatziki, ingredients: lines });
    const kcal = (of: ReturnType<typeof view>) =>
      of.nutritionRows?.find((row) => row.sourceUnit === "kcal")?.amountPerServing;

    const egg = grams("ing-mvt-egg", 97);
    const both = recipe([egg, grams(SENNEP, 3)]);
    const closed = new Set([gapDimensionKey(SENNEP, "nutrition")]);
    const eggOnly = kcal(view(recipe([egg])))!;
    expect(kcal(view(both, closed))).toBeCloseTo(eggOnly, 9);
    expect(view(both, closed).nutritionComplete).toBe(true);
    // Uten avgjørelsen er linjen «mangler»: 97 av 100 g har tall, så energien deles på 0,97.
    expect(kcal(view(both))).toBeCloseTo(eggOnly / 0.97, 9);
    expect(view(both).nutritionComplete).toBe(false);
  });
});
