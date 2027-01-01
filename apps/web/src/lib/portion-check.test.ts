import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PORTION_REFERENCE, PortionSignal, type Recipe, portionSignals } from "@etisk-mat/domain";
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

/** Avvik i utredningen som standardtilbehøret har løst siden (docs/plans/hele-maltider.md, del 4). */
const SOLVED_BY_SIDES: Readonly<Record<string, readonly string[]>> = {
  "recipe-frittata-med-asparges": ["lite energi"],
};

describe("porsjonskontrollen mot utredningen", () => {
  it("bruker de vedtatte referansene", () => {
    const { basis: _basis, ...references } = study.references;
    expect(PORTION_REFERENCE).toEqual(references);
  });

  const dishes = committedSiteRecipes().map((recipe) => [recipe.id, recipe] as const);
  // Utredningen gjelder rettene som fantes da. Nye retter vurderes i agentkøen (#1108).
  const studied = dishes.flatMap(([id, recipe]) => {
    const assessment = study.recipes.find(({ recipeId }) => recipeId === id);
    return assessment ? [[id, recipe, assessment] as const] : [];
  });
  const added = dishes.filter(([id]) => !studied.some(([studiedId]) => studiedId === id));

  it.each(dishes)("%s: er vurdert med antallet oppskriften har", (_id, recipe) => {
    expect(recipe.portions?.review?.servings).toBe(recipe.servings);
  });

  it("ingenting sperrer de nye rettene", () => {
    // Energien prøves i kjøringen. Nye varer får næringstall i databasen, og de er ikke alltid eksportert hit, så her
    // kan en rett se ut til å ha for lite energi.
    const isSignal = (code: string) => PortionSignal.safeParse(code).success;
    const open = added.map(([id, recipe]) => [id, blocking(recipe).filter((c) => !isSignal(c))]);
    expect(open.filter(([, codes]) => codes!.length > 0)).toEqual([]);
  });

  it("sperrer en rett som ikke er vurdert", () => {
    const [, recipe] = dishes[0]!;
    expect(blocking({ ...recipe, portions: undefined })).not.toEqual([]);
  });

  it.each(studied)("%s: har samme antall og avvik som i simuleringen", (id, recipe, assessment) => {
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
    const signals = portionSignals(portionCase, study.references, servings);
    const solved = SOLVED_BY_SIDES[id] ?? [];
    expect(signals).toEqual(expect.arrayContaining([...solved]));
    expect(blocking(open)).toEqual(signals.filter((signal) => !solved.includes(signal)));
    expect(blocking(recipe)).toEqual([]);
  });
});
