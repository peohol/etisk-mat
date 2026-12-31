import { describe, expect, it } from "vitest";
import {
  committedCookedForm,
  committedRecipeView,
  committedSiteRecipes,
} from "@/lib/committed-basis";
import type { PortionAssessment } from "@/lib/portion-assessment";
import { simulateDish } from "@/lib/portion-simulation";

const references: PortionAssessment["references"] = {
  meals: { middag: { low: 400, reference: 600, high: 800 } },
  mainPartShare: { low: 0.5, reference: 0.6, high: 0.75 },
  cookedGrams: {},
  basis: "Testtall.",
};

/** Samme rett delt på det dobbelte i modell D og E. */
function simulated(recipeId: string) {
  const recipe = committedSiteRecipes().find(({ id }) => id === recipeId)!;
  const servings = recipe.servings * 2;
  const chosen = { servings, low: servings, high: servings, reason: "Test." };
  const dish = simulateDish(
    recipe,
    {
      recipeId,
      source: { statement: "Test." },
      findings: [{ category: "E", text: "Test.", certainty: "høy" }],
      uncertainty: "lav",
      followUp: "Ingen.",
      primaryMeal: "middag",
      mealPart: "selvstendig",
      eatenWith: [],
      corrections: [],
      modelD: chosen,
      modelE: chosen,
    },
    { references },
    committedRecipeView,
    committedCookedForm,
  );
  return { recipe, dish };
}

describe("simuleringen av porsjonsmodellene", () => {
  it("gir halv energi og halv pris når retten deles på dobbelt så mange", () => {
    const { dish } = simulated("recipe-spagetti-med-laks-flotesaus-og-dill");
    const { A, B, E } = dish.models;
    expect(B).toMatchObject({ servings: A.servings, kcal: A.kcal, nok: A.nok });
    expect(E.kcal / A.kcal).toBeCloseTo(0.5, 2);
    expect(E.nok! / A.nok!).toBeCloseTo(0.5, 5);
  });

  it("lar hver person få like mye av tilbehøret som er regnet per person", () => {
    const { recipe, dish } = simulated("recipe-falafel");
    const perPerson = recipe.ingredients.findIndex(({ gramPerServing }) => gramPerServing);
    const kcalOf = (model: "A" | "E") =>
      dish.models[model].view.ingredientContributions[perPerson]!.nutrients.kcal! /
      dish.models[model].servings;
    expect(kcalOf("E")).toBeCloseTo(kcalOf("A"), 5);
    // Så energien faller med mindre enn halvparten.
    expect(dish.models.E.kcal / dish.models.A.kcal).toBeGreaterThan(0.55);
  });

  it("veier risen per person kokt og pitabrødet som det er", () => {
    // Matvaretabellen: 343 kcal i 100 g tørr ris og 111 i kokt, så 55 g blir 55 × 343 / 111 = ca. 170 g.
    const { portionCase } = simulated("recipe-karrigryte-med-potet-og-kikerter").dish;
    expect(portionCase.cookedPerPersonGrams).toBeGreaterThan(165);
    expect(portionCase.cookedPerPersonGrams).toBeLessThan(175);
    expect(simulated("recipe-falafel").dish.portionCase.cookedPerPersonGrams).toBe(75);
  });
});
