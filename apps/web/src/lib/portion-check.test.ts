import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PORTION_REFERENCE, type Recipe, portionSignals } from "@etisk-mat/domain";
import {
  committedCookedForm,
  committedIngredients,
  committedRecipeView,
  committedSiteRecipes,
} from "@/lib/committed-basis";
import { PortionAssessment } from "@/lib/portion-assessment";
import { recipePortionProblems } from "@etisk-mat/matvaretabellen";
import { simulateDish } from "@/lib/portion-simulation";

const study = PortionAssessment.parse(
  JSON.parse(
    readFileSync(
      fileURLToPath(
        new URL("../../../../docs/plans/porsjonssystem/vurdering.json", import.meta.url),
      ),
      "utf8",
    ),
  ),
);

/** Det som må avgjøres før porsjonene er i orden. */
const blocking = (recipe: Recipe) =>
  recipePortionProblems(recipe, committedRecipeView(recipe), committedIngredients)
    .filter((problem) => problem.blocking)
    .map(({ code }) => code);

describe("porsjonskontrollen mot utredningen", () => {
  it("bruker de vedtatte referansene", () => {
    const { basis: _basis, ...references } = study.references;
    expect(PORTION_REFERENCE).toEqual(references);
  });

  const dishes = committedSiteRecipes().map((recipe) => [recipe.id, recipe] as const);
  it.each(dishes)("%s: er vurdert, med samme antall og avvik som i simuleringen", (id, recipe) => {
    const assessment = study.recipes.find(({ recipeId }) => recipeId === id)!;
    const { servings } = assessment.modelE;
    expect(recipe.servings).toBe(servings);
    const { portionCase } = simulateDish(
      recipe,
      assessment,
      study,
      committedRecipeView,
      committedCookedForm,
    );
    const { accepted: _accepted, ...review } = recipe.portions!.review!;
    const open = { ...recipe, portions: { ...recipe.portions!, review } };
    expect(blocking(open)).toEqual(portionSignals(portionCase, study.references, servings));
    expect(blocking(recipe)).toEqual([]);
  });
});
