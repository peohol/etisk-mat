import { describe, expect, it } from "vitest";
import { Recipe } from "./recipe";
import {
  acceptsReviewDecision,
  carryOverDismissedWarnings,
  matchChoicePayload,
  pendingReviewIssues,
  ReviewResolution,
  type ReviewIssue,
  type ReviewResolutionAction,
} from "./reviewIssue";
import {
  detectMissingFryingFatReviewIssues,
  detectSuspectedMismatchReviewIssues,
} from "./reviewIssueDetection";
import { planReviewResolutions } from "./reviewResolutionPlan";
import { countedUnitCheck } from "./quantityCrossCheck";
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
    for (const text of [
      "Stek brødet sprøtt i litt olivenolje i stekepannen.",
      "Varm litt olje i en panne. Stek løken gyllen.",
      "Smelt smøret i stekepannen.",
      "Fres løken i 2 ss smør til den er blank.",
      "Varm en panne med litt rapsolje, og brun kjøttet.",
    ]) {
      expect(detect(step(text, [1])), text).toMatchObject([
        { kind: "missing_ingredient", severity: "warning", context: { steps: [text] } },
      ]);
    }
  });

  it("men ikke når linjen er med, når fettet ikke stekes i, eller i «finn frem»", () => {
    expect(detect(step("Stek brødet i olivenoljen.", [0, 1]))).toEqual([]);
    expect(detect(step("Stek brødet. Drypp over litt olivenolje.", [1]))).toEqual([]);
    expect(detect(step("Finn frem olje og stekepanne.", [], "gather_ingredients"))).toEqual([]);
  });

  it("og ikke når fettet smører en form eller et brett, eller steget ikke steker i panne", () => {
    for (const text of [
      "Smør stekebrettet.",
      "Smør stekebrettet med litt olje.",
      "Smør en stekeform med litt olje.",
      "Smør formen, og stek kaken i 40 minutter.",
      "Kle stekebrettet med bakepapir og pensle med olje.",
      "Rør sammen smør og brunt sukker.",
      "Varm stekeovnen til 200 °C, og pensle formen med olje. Stek i 20 minutter.",
      "Stek grønnsakene med litt olje i ovnen.",
    ]) {
      expect(detect(step(text, [1])), text).toEqual([]);
    }
  });

  describe("steking uten at fett er nevnt (#1143)", () => {
    const fry = (text: string, refs: number[], equipment: string[]) => ({
      ...step(text, refs),
      equipment,
    });
    const PLANTAIN = "Varm bønnene på svak varme. Stek kokebananen i en annen stekepanne så lenge.";
    const oiled = fry("Varm olivenoljen, og brun kjøttdeigen.", [0, 2], ["stor stekepanne"]);

    it("gir en sak når verken steget, maten eller pannen har fått fett", () => {
      expect(detect(oiled, fry(PLANTAIN, [1], ["liten kjele", "stekepanne"]))).toMatchObject([
        { kind: "missing_ingredient", context: { steps: [PLANTAIN] } },
      ]);
      expect(detect(fry("Legg i laksen, og brun den på alle sider.", [1], ["Wok"]))).toHaveLength(
        1,
      );
    });

    it("men ikke når steget fortsetter i samme panne, eller maten alt er vendt i fett", () => {
      expect(
        detect(oiled, fry("Tilsett løken, og stek videre.", [1], ["Stor stekepanne"])),
      ).toEqual([]);
      const rubbed = fry("Gni fisken med olivenoljen.", [0, 1], ["fat"]);
      expect(detect(rubbed, fry("Stek fisken gyllen.", [1], ["stekepanne"]))).toEqual([]);
    });

    it.each([
      ["Stek kaken midt i ovnen.", "panne"],
      ["Ta av folien, og stek i 10 minutter til.", "grytekluter"],
      ["Stek grønnsakene i 30 minutter.", "langpanne"],
      ["Stek pannekakene gylne.", "slippbelagt stekepanne"],
      ["Stek frøene i en tørr stekepanne.", "stekepanne"],
      ["Stek baconet i sitt eget fett.", "stekepanne"],
      ["Kok pastaen mens løken steker.", "stor gryte"],
      ["Topp med stekt løk.", "stekepanne"],
      ["Gratiner til toppen er brun.", "stekepanne"],
    ])("og ikke for «%s» (%s)", (text, pan) => {
      expect(detect(fry(text, [1], [pan]))).toEqual([]);
    });
  });

  it("en avvisning overlever at steget får ny ordlyd og nytt nummer", () => {
    const [first] = detect(step("Stek brødet i litt olje.", [1]));
    const again = detect({ ...step("Fres brødterningene sprø i olivenolje.", [1]), order: 4 });
    expect(carryOverDismissedWarnings(again, [{ ...first!, status: "dismissed" }])).toMatchObject([
      { status: "dismissed" },
    ]);
  });

  it("et annet fett som mangler etter at oljen er lagt til, trenger en ny beslutning", () => {
    const decidedAt = "2026-12-26T12:00:00.000Z";
    const decision = (issueId: string) =>
      ReviewResolution.parse({
        id: "res-1",
        issueId,
        action: "add_ingredient",
        structuredPayload: {
          ingredientId: "ing-mvt-olivenolje",
          displayQuantity: 5,
          displayUnit: "g",
        },
        createdAt: decidedAt,
        updatedAt: decidedAt,
      });
    const steps = [step("Stek løken i olje.", [1]), step("Stek kjøttet i smør.", [1])];
    const [before] = detect(...steps);
    expect(pendingReviewIssues([before!], [decision(before!.id)])).toEqual([]);
    // Neste kjøring: oljen er på plass, smøret mangler fortsatt.
    const [after] = detectMissingFryingFatReviewIssues(
      CANDIDATE,
      names,
      [step("Stek løken i olje.", [0, 1]), steps[1]!],
      "2026-12-26T13:00:00.000Z",
    );
    expect(after!.id).toBe(before!.id);
    expect(pendingReviewIssues([after!], [decision(after!.id)])).toEqual([after]);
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

describe("countedUnitCheck", () => {
  const check = (text: string, displayQuantity: number, countedUnit?: string) =>
    countedUnitCheck([text], { displayQuantity, ...(countedUnit ? { countedUnit } : {}) });
  it("to fedd hvitløk er ikke to hele hvitløk", () => {
    for (const text of ["2 cloves of garlic", "2 large garlic cloves, minced", "2 fedd hvitløk"]) {
      expect(check(text, 2)).toEqual({ ok: false, expected: ["fedd"] });
      expect(check(text, 2, "skive")).toEqual({ ok: false, expected: ["fedd"] });
      expect(check(text, 2, "fedd")).toEqual({ ok: true });
    }
    expect(check("1 can of beans", 1)).toEqual({ ok: false, expected: ["boks"] });
    expect(check("2 pieces of ginger", 2)).toEqual({ ok: false, expected: [] });
  });
  it("leser stilk, bukett, blad og filet (#1064)", () => {
    for (const [text, unit] of [
      ["2 stalks celery", "stilk"],
      ["2 large broccoli florets", "bukett"],
      ["2 iceberg lettuce leaves", "blad"],
      ["2 skinless salmon fillets", "filet"],
      ["2 laksefileter", null],
    ] as const) {
      expect(check(text, 2), text).toEqual(
        unit === null ? { ok: true } : { ok: false, expected: [unit] },
      );
      if (unit !== null) expect(check(text, 2, unit), text).toEqual({ ok: true });
    }
    expect(check("1 handful mint leaves", 1, "blad")).toEqual({ ok: false, expected: [] });
    expect(check("1 head broccoli florets", 1)).toEqual({ ok: true });
  });
  it("en ingrediens som selv er delen, telles i hele stykker", () => {
    const named = (text: string, name: string, countedUnit?: string) =>
      countedUnitCheck(
        [text],
        { displayQuantity: 2, ...(countedUnit ? { countedUnit } : {}) },
        name,
      );
    expect(named("2 chicken fillets", "Kyllingfilet")).toEqual({ ok: true });
    expect(named("2 chicken fillets", "Kyllingfilet", "filet").ok).toBe(false);
    expect(named("2 bay leaves", "Laurbærblad")).toEqual({ ok: true });
    expect(named("2 salmon fillets", "Laks").ok).toBe(false);
  });
  it("hele stykker har ingen enhet", () => {
    for (const text of [
      "2 large onions, cut into wedges",
      "2 onions in slices",
      "2 løk i skiver",
    ]) {
      expect(check(text, 2), text).toEqual({ ok: true });
      expect(check(text, 2, "båt"), text).toEqual({ ok: false, expected: null });
    }
  });
});

describe("withSourceOptional", () => {
  const marked = (sourceLine: string, extra: object = {}) =>
    withSourceOptional(
      recipeOf([grams("ing-x", 50, { sourceLines: [sourceLine], ...extra })]).ingredients[0]!,
    ).optional;
  it("leser bare av kildelinjen om en linje er valgfri, med og uten mengde", () => {
    expect(marked("¼ chile pepper, seeds removed (optional)")).toBe(true);
    expect(marked("2 oz bread (optional—leave out for a thinner soup)")).toBe(true);
    expect(marked("1 cucumber (optionally peeled)")).toBe(false);
    expect(marked("1 lb tomatoes")).toBe(false);
    const [unspecified] = recipeOf([
      { ingredientId: "ing-x", unspecifiedQuantity: true, sourceLines: ["Cilantro (optional)"] },
    ]).ingredients;
    expect(withSourceOptional(unspecified!).optional).toBe(true);
  });
});
