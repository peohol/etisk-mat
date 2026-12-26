import { describe, expect, it } from "vitest";
import { Recipe } from "./recipe";
import {
  acceptsReviewDecision,
  matchChoicePayload,
  ReviewResolution,
  type ReviewIssue,
  type ReviewResolutionAction,
} from "./reviewIssue";
import {
  detectMissingFryingFatReviewIssues,
  detectSuspectedMismatchReviewIssues,
} from "./reviewIssueDetection";
import { planReviewResolutions } from "./reviewResolutionPlan";
import { withSourceOptional } from "./sourceQuantity";

const TS = "2026-06-25T00:00:00.000Z";
const NOW = "2026-12-26T12:00:00.000Z";
const CANDIDATE = "8d255769-821b-426f-bc66-a8d19c66ec72";

function recipeOf(ingredients: unknown[]): Recipe {
  return Recipe.parse({
    id: "recipe-test",
    title: "Test",
    slug: "test",
    servings: 4,
    ingredients,
    steps: ["Bland alt."],
    structuredSteps: [{ id: "s-0", order: 0, kind: "combine", text: "Bland alt." }],
    source: { id: "srcmeta", sourceType: "other", title: "Kilde", retrievedAt: TS },
    isExampleData: false,
    createdAt: TS,
    updatedAt: TS,
  });
}

const CHILI_LINE = "3–6 fresh serrano chili peppers (start with 3)";
const SALSA = recipeOf([
  { ingredientId: "ing-mvt-lok", displayQuantity: 0.5, displayUnit: "stk" },
  {
    ingredientId: "ing-mvt-jalape-o",
    displayQuantity: 6,
    displayQuantityMin: 3,
    displayUnit: "stk",
    canonicalQuantity: 84,
    canonicalUnit: "g",
    note: "begynn med 3",
    form: "hakket",
    sourceLines: [CHILI_LINE],
  },
]);

const OIL_TEXT = "fry it in a little olive oil";
const grams = (ingredientId: string, quantity: number, extra: object = {}) => ({
  ingredientId,
  displayQuantity: quantity,
  displayUnit: "g",
  canonicalQuantity: quantity,
  canonicalUnit: "g",
  ...extra,
});
const GAZPACHO = recipeOf([
  {
    ingredientId: "ing-mvt-olivenolje",
    displayQuantity: 2,
    displayUnit: "ss",
    canonicalQuantity: 30,
    canonicalUnit: "ml",
    section: "Suppe",
  },
  grams("ing-mvt-loff", 160, { section: "Garnityr", isGarnish: true }),
]);

const FRY_STEP = {
  ...GAZPACHO.structuredSteps![0]!,
  kind: "cook" as const,
  text: "Stek brødet sprøtt i litt olivenolje i stekepannen.",
  ingredientRefs: [{ recipeIngredientPosition: 1 }],
};
const FINDING = {
  category: "merge_identitet" as const,
  detail: "Serrano er ikke jalapeño.",
  linePosition: 1,
};

/** Problemene slik kjøringen selv finner dem. */
const [WRONG_CHILI] = detectSuspectedMismatchReviewIssues(
  CANDIDATE,
  [FINDING],
  SALSA.ingredients,
  new Set(),
  TS,
);
const [MISSING_OIL] = detectMissingFryingFatReviewIssues(
  CANDIDATE,
  ["Olivenolje", "Loff"],
  [FRY_STEP],
  TS,
);

const apply = (
  recipe: Recipe,
  issue: ReviewIssue,
  action: ReviewResolutionAction,
  structuredPayload: Record<string, unknown>,
) =>
  planReviewResolutions(
    recipe,
    [issue],
    [
      ReviewResolution.parse({
        id: "res-1",
        issueId: issue.id,
        action,
        structuredPayload,
        createdAt: TS,
        updatedAt: TS,
      }),
    ],
    NOW,
  );
const chooseChili = () =>
  apply(
    SALSA,
    WRONG_CHILI!,
    "choose_match",
    matchChoicePayload("ing-chili", SALSA.ingredients[1]!, "serrano"),
  );
const addOil = (payload: Record<string, unknown> = {}) =>
  apply(GAZPACHO, MISSING_OIL!, "add_ingredient", {
    ingredientId: "ing-mvt-olivenolje",
    section: "Garnityr",
    sourceText: OIL_TEXT,
    displayQuantity: 5,
    displayUnit: "g",
    note: "anslått mengde; til steking",
    ...payload,
  });

describe("retting av feil ingrediens og manglende linje (#769, #787)", () => {
  it("bytter ingrediens, og beholder mengde, notat og de andre linjene", () => {
    const plan = chooseChili();
    expect(plan.requeue).toBe(true);
    const [onion, chili] = plan.recipe.ingredients;
    expect(onion).toEqual(SALSA.ingredients[0]);
    // Vekten 84 g var 6 jalapeño à 14 g. Den må regnes på nytt for chilipepper (6 × 7 = 42 g).
    expect(chili).toEqual({
      ingredientId: "ing-chili",
      confirmedIngredientId: "ing-chili",
      displayQuantity: 6,
      displayQuantityMin: 3,
      displayUnit: "stk",
      note: "serrano, begynn med 3",
      form: "hakket",
      optional: false,
      sourceLines: [CHILI_LINE],
    });
  });

  it("legger til en manglende linje sist, som garnityr, uten å røre den andre oljen", () => {
    const plan = addOil();
    expect(plan.recipe.ingredients.slice(0, 2)).toEqual(GAZPACHO.ingredients);
    expect(plan.recipe.ingredients[2]).toEqual({
      ingredientId: "ing-mvt-olivenolje",
      confirmedIngredientId: "ing-mvt-olivenolje",
      displayQuantity: 5,
      displayUnit: "g",
      canonicalQuantity: 5,
      canonicalUnit: "g",
      note: "anslått mengde; til steking",
      section: "Garnityr",
      isGarnish: true,
      optional: false,
    });
    // Stegene må lages på nytt, så de viser til den nye linjen.
    expect(plan.recipe.structuredSteps).toBeUndefined();
  });

  it("innfører ikke en linje uten mengde, eller en som alt står i samme del", () => {
    const without = addOil({ displayQuantity: undefined });
    expect(without.outcomes[0]).toMatchObject({ applied: false });
    expect(without.recipe).toBe(GAZPACHO);
    expect(addOil({ section: "Suppe" }).outcomes[0]).toMatchObject({
      applied: false,
      reason: expect.stringContaining("står alt"),
    });
  });

  it("kan avgjøres også når oppskriften er publisert", () => {
    for (const kind of ["missing_ingredient", "uncertain_ingredient_match"] as const) {
      expect(acceptsReviewDecision("published", { kind })).toBe(true);
      expect(acceptsReviewDecision("rejected", { kind })).toBe(false);
    }
  });
});

describe("det kjøringen selv melder", () => {
  const step = (text: string, refs: number[], kind = "cook") => ({
    ...FRY_STEP,
    kind: kind as "cook",
    text,
    ingredientRefs: refs.map((recipeIngredientPosition) => ({ recipeIngredientPosition })),
  });
  const names = ["Olivenolje", "Loff"];
  const detect = (...steps: ReturnType<typeof step>[]) =>
    detectMissingFryingFatReviewIssues(CANDIDATE, names, steps, TS);

  it("steking i fett som ikke står på listen", () => {
    expect(detect(step("Stek brødet sprøtt i litt olivenolje i stekepannen.", [1]))).toMatchObject([
      { kind: "missing_ingredient", severity: "warning", stepOrder: 0 },
    ]);
  });

  it("men ikke når linjen er med, når fettet ikke stekes i, eller i «finn frem»", () => {
    expect(detect(step("Stek brødet i olivenoljen.", [0, 1]))).toEqual([]);
    expect(detect(step("Stek brødet. Drypp over litt olivenolje.", [1]))).toEqual([]);
    expect(detect(step("Finn frem olje og stekepanne.", [], "gather_ingredients"))).toEqual([]);
  });

  it("skeptikerens funn om feil kobling blir et problem på linjen, til den er bekreftet", () => {
    const run = (ingredients = SALSA.ingredients, uncertain: number[] = []) =>
      detectSuspectedMismatchReviewIssues(
        CANDIDATE,
        [FINDING, { ...FINDING, linePosition: 99 }, { ...FINDING, linePosition: undefined }],
        ingredients,
        new Set(uncertain),
        TS,
      );
    expect(run()).toMatchObject([{ kind: "uncertain_ingredient_match", linePosition: 1 }]);
    expect(run(SALSA.ingredients, [1])).toEqual([]);
    expect(run(chooseChili().recipe.ingredients)).toEqual([]);
  });
});

describe("withSourceOptional", () => {
  const marked = (sourceLine: string, extra: object = {}) =>
    withSourceOptional(
      recipeOf([grams("ing-x", 50, { sourceLines: [sourceLine], ...extra })]).ingredients[0]!,
    ).optional;
  it("leser bare av kildelinjen om en linje med mengde er valgfri", () => {
    expect(marked("¼ chile pepper, seeds removed (optional)")).toBe(true);
    expect(marked("2 oz bread (optional—leave out for a thinner soup)")).toBe(true);
    expect(marked("1 cucumber (optionally peeled)")).toBe(false);
    expect(marked("1 lb tomatoes")).toBe(false);
    const [unspecified] = recipeOf([
      { ingredientId: "ing-x", unspecifiedQuantity: true, sourceLines: ["Cilantro (optional)"] },
    ]).ingredients;
    expect(withSourceOptional(unspecified!).optional).toBe(false);
  });
});
