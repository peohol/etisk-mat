import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { PORTION_REFERENCE, RecipePortions, portionSignals, withPortions } from "@etisk-mat/domain";
import {
  committedCookedForm,
  committedIngredients,
  committedRecipeView,
  committedSiteRecipes,
} from "@/lib/committed-basis";
import { PortionAssessment } from "@/lib/portion-assessment";
import { recipePortionProblems } from "@/lib/portion-check";
import { simulateDish } from "@/lib/portion-simulation";

const read = (name: string): unknown =>
  JSON.parse(
    readFileSync(
      fileURLToPath(new URL(`../../../../docs/plans/porsjonssystem/${name}`, import.meta.url)),
      "utf8",
    ),
  );
const study = PortionAssessment.parse(read("vurdering.json"));
const chosen = z.record(RecipePortions).parse(read("standardporsjoner.json"));

const problemsOf = (id: string, change: (portions: RecipePortions) => RecipePortions) => {
  const recipe = committedSiteRecipes().find((candidate) => candidate.id === id)!;
  const reviewed = withPortions(recipe, change(chosen[id]!));
  return recipePortionProblems(reviewed, committedRecipeView(reviewed), committedIngredients);
};

describe("porsjonskontrollen mot utredningen", () => {
  it("bruker de vedtatte referansene", () => {
    const { basis: _basis, ...references } = study.references;
    expect(PORTION_REFERENCE).toEqual(references);
  });

  const dishes = study.recipes.map((assessment) => [assessment.recipeId, assessment] as const);
  it.each(dishes)("%s: samme antall og samme avvik som i simuleringen", (id, assessment) => {
    const recipe = committedSiteRecipes().find((candidate) => candidate.id === id)!;
    const { servings } = assessment.modelE;
    expect(chosen[id]!.review!.servings).toBe(servings);
    const { portionCase } = simulateDish(
      recipe,
      assessment,
      study,
      committedRecipeView,
      committedCookedForm,
    );
    const simulated = portionSignals(portionCase, study.references, servings);
    const withoutAccepted = problemsOf(id, ({ review, ...rest }) => {
      const { accepted: _accepted, ...open } = review!;
      return { ...rest, review: open };
    });
    expect(withoutAccepted.filter(({ blocking }) => blocking).map(({ code }) => code)).toEqual(
      simulated,
    );
    // Alle avvikene er vurdert, så ingenting gjenstår.
    expect(problemsOf(id, (portions) => portions).filter(({ blocking }) => blocking)).toEqual([]);
  });
});
