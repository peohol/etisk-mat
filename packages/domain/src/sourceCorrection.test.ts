import { describe, expect, it } from "vitest";
import {
  carryOverRegisteredIssues,
  ReviewIssue,
  ReviewResolution,
  sourceCorrectionPayload,
} from "./reviewIssue";
import { planReviewResolutions } from "./reviewResolutionPlan";
import { numbersWithoutBasis } from "./quantityCrossCheck";
import { Recipe } from "./recipe";
import {
  checkSourceCorrection,
  isResolvedSourceShare,
  sourceShare,
  type SourceCorrection,
} from "./sourceCorrection";

const TS = "2026-12-28T06:00:00.000Z";
const LATER = "2026-12-29T06:00:00.000Z";
const HALF_BROTH =
  "If you used dry chickpeas, use the cooking water and broth half and half, instead of pure broth.";
const SALMON = "4 ea. (24 ounces) skinless wild salmon fillets, pin bones removed";

const BROTH_LINE = {
  ingredientId: "ing-gronnsakskraft",
  displayQuantity: 474,
  displayUnit: "ml",
  canonicalQuantity: 474,
  canonicalUnit: "ml",
  sourceLines: ["2 cups of vegetable broth"],
};
const SALMON_LINE = {
  ingredientId: "ing-laks",
  displayQuantity: 4,
  displayUnit: "stk",
  countedUnit: "filet",
  canonicalQuantity: 672,
  canonicalUnit: "g",
  note: "villaks uten skinn og bein",
  sourceLines: [SALMON],
};
const STEPS = ["Kok kikertene møre i 40–50 minutter.", "Kok løken i grønnsakskraften."];
const recipe = Recipe.parse({
  id: "recipe-test",
  title: "Testrett",
  slug: "testrett",
  servings: 4,
  ingredients: [BROTH_LINE, SALMON_LINE],
  equipment: [],
  steps: STEPS,
  source: { id: "srcmeta-test", sourceType: "manual_entry", title: "Kilde", retrievedAt: TS },
  isExampleData: false,
  createdAt: TS,
  updatedAt: TS,
});
const [broth, salmon] = recipe.ingredients;

/** Mengdene er regnet for hånd: 474 ÷ 2 = 237 ml, som rundes til 2,4 dl i teksten. */
const BROTH_CORRECTION: SourceCorrection = {
  displayQuantity: 237,
  displayUnit: "ml",
  note: "og like mye av kokevannet. Bruker du ferdigkokte kikerter, bruk 474 ml kraft",
  steps: [`${STEPS[0]} Ta vare på 2,4 dl av kokevannet.`, STEPS[1]!],
};

describe("sourceShare", () => {
  it.each([
    [HALF_BROTH, 0.5],
    ["Bruk halvparten kraft og resten vann", 0.5],
    ["two thirds of the broth", 2 / 3],
    ["one quarter of the sugar", 0.25],
    ["½ of the broth", 0.5],
  ])("«%s»", (text, factor) => {
    expect(sourceShare(text)?.factor).toBeCloseTo(factor, 10);
  });

  it.each([
    "half a cup of broth",
    "2 cups of vegetable broth",
    "half of the broth and one third of the water",
  ])("«%s» oppgir ikke én andel", (text) => {
    expect(sourceShare(text)).toBeNull();
  });
});

describe("checkSourceCorrection", () => {
  const check = (correction: SourceCorrection, sourceText = HALF_BROTH, line = broth) =>
    checkSourceCorrection(correction, sourceText, recipe, line);

  it("halvparten av 474 ml er 237 ml, og koden oppgir ordene den regnet fra", () => {
    expect(check(BROTH_CORRECTION)).toEqual({
      ok: true,
      quantity: {
        method: "source_share",
        factor: 0.5,
        words: "half and half",
        fromQuantity: 474,
        displayQuantity: 237,
        displayUnit: "ml",
      },
    });
  });

  it("godtar en mengde som står i kildens ord", () => {
    // 24 ounces × 28,35 g = 680 g
    expect(check({ displayQuantity: 680, displayUnit: "g" }, SALMON, salmon)).toMatchObject({
      ok: true,
      quantity: { method: "stated" },
    });
  });

  it.each([
    ["en mengde som ikke følger av andelen", { displayQuantity: 300, displayUnit: "ml" }],
    ["halvparten i en annen enhet enn linjens", { displayQuantity: 237, displayUnit: "g" }],
    ["en mengde uten enhet", { displayQuantity: 237 }],
    ["et tall i notatet uten grunnlag", { note: "og 300 ml kokevann" }],
    ["en ny tid i et steg", { steps: [STEPS[0]!, "Kok løken i 17 minutter."] }],
    ["ingen endring", { displayQuantity: 474, displayUnit: "ml" }],
    ["et tomt forslag", {}],
  ] satisfies [string, SourceCorrection][])("avviser %s", (_name, correction) => {
    expect(check(correction)).toMatchObject({ ok: false });
  });

  it("deler ikke en mengde som alt er delt, én gang til", () => {
    const halved = { ...broth!, displayQuantity: 237 };
    expect(check({ displayQuantity: 119, displayUnit: "ml" }, HALF_BROTH, halved)).toMatchObject({
      ok: false,
      problem: expect.stringContaining("står ikke i kildelinjen"),
    });
  });

  it("uten linje kan bare stegene rettes", () => {
    expect(
      checkSourceCorrection({ note: "med vann" }, HALF_BROTH, recipe, undefined),
    ).toMatchObject({ ok: false });
    expect(
      checkSourceCorrection({ steps: ["Kok løken i vann."] }, HALF_BROTH, recipe, undefined),
    ).toEqual({ ok: true });
  });
});

describe("numbersWithoutBasis", () => {
  it.each([
    ["1,1 dl", 114, true],
    ["1,4 dl", 135, true],
    ["2,4 dl", 237, true],
    ["237 ml", 237, true],
    ["2,3 dl", 237, false],
    ["235 ml", 237, false],
    ["1 dl", 114, false],
  ])("«%s» for %d ml: %s", (text, displayQuantity, supported) => {
    const lines = [{ displayQuantity, displayUnit: "ml" as const }];
    const missing = numbersWithoutBasis(`Ta vare på ${text} av vannet`, { texts: [], lines });
    expect(missing).toEqual(supported ? [] : [text]);
  });
});

const deviation = (linePosition: number, sourceText: string, extra: object = {}): ReviewIssue =>
  ReviewIssue.parse({
    id: `issue-c-source_deviation-line${linePosition}`,
    kind: "source_deviation",
    severity: "blocker",
    subjectType: "recipe_line",
    candidateId: "c",
    linePosition,
    ingredientId: recipe.ingredients[linePosition]!.ingredientId,
    explanation: "Oppskriften avviker fra kilden.",
    context: { sourceText, sourceLines: recipe.ingredients[linePosition]!.sourceLines },
    detectedAt: TS,
    ...extra,
  });

describe("isResolvedSourceShare", () => {
  const resolved = deviation(0, HALF_BROTH, { status: "resolved" });
  const corrected = (displayQuantity: number, displayUnit = "ml") => ({
    sourceLines: [...BROTH_LINE.sourceLines, HALF_BROTH],
    displayQuantity,
    displayUnit,
  });

  // 2 cups × 236,6 ml = 473 ml, og halvparten er 237 ml.
  it("godtar halvparten av kildens mengde når avviket er løst", () => {
    expect(isResolvedSourceShare(corrected(237), [resolved])).toBe(true);
  });

  it.each([
    ["et annet tall", corrected(300)],
    ["en fjerdedel, altså delt to ganger", corrected(118)],
    ["samme tall i en annen enhet", corrected(237, "g")],
    ["en linje uten kildens ord om andelen", { ...corrected(237), sourceLines: ["2 cups"] }],
  ])("avviser %s", (_name, line) => {
    expect(isResolvedSourceShare(line, [resolved])).toBe(false);
  });

  it("avviser riktig tall uten et løst avvik, så modellen ikke kan dele en mengde selv", () => {
    expect(isResolvedSourceShare(corrected(237), [])).toBe(false);
    expect(isResolvedSourceShare(corrected(237), [deviation(0, HALF_BROTH)])).toBe(false);
    expect(
      isResolvedSourceShare(corrected(237), [{ ...resolved, kind: "ill_defined_quantity" }]),
    ).toBe(false);
  });

  // En tredjedel av 100 g er 33 g, og av 2 ss er 0,67 ss. Avrundingen skal ikke gjøre dem ukjente.
  it.each([
    ["100 g butter", 33, "g", true],
    ["100 g butter", 34, "g", false],
    ["2 tbsp butter", 0.67, "ss", true],
    ["2 tbsp butter", 0.7, "ss", false],
  ])("«%s» og «one third of»: %d %s gir %s", (source, displayQuantity, displayUnit, expected) => {
    const words = "Use one third of the butter.";
    const issue = { ...resolved, context: { sourceText: words, sourceLines: [source] } };
    const line = { sourceLines: [source, words], displayQuantity, displayUnit };
    expect(isResolvedSourceShare(line, [issue])).toBe(expected);
  });
});

describe("correct_from_source i planen", () => {
  const plan = (
    position: number,
    sourceText: string,
    correction: SourceCorrection,
    ingredients = recipe.ingredients,
  ) => {
    const issue = deviation(position, sourceText);
    return planReviewResolutions(
      { ...recipe, ingredients },
      [issue],
      [
        ReviewResolution.parse({
          id: "res-1",
          issueId: issue.id,
          action: "correct_from_source",
          structuredPayload: sourceCorrectionPayload(correction, sourceText, ingredients[position]),
          createdAt: TS,
          updatedAt: TS,
        }),
      ],
      LATER,
    );
  };

  it("retter mengde, notat og steg samlet, og lar de andre linjene stå", () => {
    const result = plan(0, HALF_BROTH, BROTH_CORRECTION);
    expect(result.outcomes).toMatchObject([{ applied: true }]);
    expect(result.recipe.ingredients[0]).toMatchObject({
      displayQuantity: 237,
      displayUnit: "ml",
      canonicalQuantity: 237,
      canonicalUnit: "ml",
      note: BROTH_CORRECTION.note,
      sourceLines: ["2 cups of vegetable broth", HALF_BROTH],
    });
    expect(result.recipe.steps).toEqual(BROTH_CORRECTION.steps);
    expect(result.recipe.ingredients[1]).toEqual(salmon);
  });

  it("et nytt notat endrer verken mengde, vekt eller steg", () => {
    const note = "uten skinn og bein. Kilden bruker villaks; tallene her gjelder oppdrettslaks";
    const result = plan(1, SALMON, { note });
    expect(result.recipe.ingredients[1]).toEqual({ ...salmon, note });
    expect(result.recipe.steps).toEqual(STEPS);
  });

  it("vekten av telte stykker følger andelen: 4 stk på 672 g blir 2 stk på 336 g", () => {
    const words = "Use half of the salmon";
    const result = plan(1, words, { displayQuantity: 2, displayUnit: "stk" });
    expect(result.recipe.ingredients[1]).toMatchObject({
      displayQuantity: 2,
      countedUnit: "filet",
      canonicalQuantity: 336,
      canonicalUnit: "g",
    });
  });

  it.each([
    ["en annen linje har overtatt plassen", [salmon!]],
    ["linjen er flyttet", [salmon!, broth!]],
    ["to linjer er like", [broth!, broth!]],
  ])("retter ingenting når %s", (_name, ingredients) => {
    const result = plan(0, HALF_BROTH, { note: "og kokevann" }, ingredients);
    expect(result.outcomes).toMatchObject([{ applied: false }]);
    expect(result.recipe.ingredients).toEqual(ingredients);
  });

  it("en mengde som ikke følger av kildens ord, tas ikke i bruk", () => {
    const result = plan(0, HALF_BROTH, { displayQuantity: 300, displayUnit: "ml" });
    expect(result.outcomes).toMatchObject([{ applied: false }]);
    expect(result.recipe.ingredients[0]).toEqual(broth);
  });
});

describe("carryOverRegisteredIssues", () => {
  const carry = (issue: ReviewIssue, ingredients = recipe.ingredients, refetched?: string) =>
    carryOverRegisteredIssues([issue], ingredients, refetched);

  it("bærer bare registrerte avvik videre, åpne som løste", () => {
    const solved = deviation(0, HALF_BROTH, { status: "resolved" });
    expect(carry(solved)).toEqual([solved]);
    expect(carry(deviation(0, HALF_BROTH))).toEqual([deviation(0, HALF_BROTH)]);
    expect(carry({ ...solved, kind: "missing_price" })).toEqual([]);
  });

  it("åpner et løst avvik når kilden er lest på nytt, men bare én gang", () => {
    const solved = deviation(0, HALF_BROTH, { status: "resolved" });
    const [reopened] = carry(solved, recipe.ingredients, LATER);
    expect(reopened).toMatchObject({ status: "open", context: { reopenedAt: LATER } });
    const solvedAgain = { ...reopened!, status: "resolved" as const };
    expect(carry(solvedAgain, recipe.ingredients, LATER)).toEqual([solvedAgain]);
  });

  it("følger linjen når linjenummeret er endret, og blir stående når linjen er borte", () => {
    expect(carry(deviation(0, HALF_BROTH), [salmon!, broth!])).toMatchObject([
      { linePosition: 1, ingredientId: "ing-gronnsakskraft" },
    ]);
    expect(carry(deviation(0, HALF_BROTH), [salmon!])).toMatchObject([
      { status: "open", linePosition: 0, ingredientId: "ing-gronnsakskraft" },
    ]);
  });
});
