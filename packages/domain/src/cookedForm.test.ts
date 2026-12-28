import { describe, expect, it } from "vitest";
import {
  cookedFormOfLine,
  lineFoodName,
  lineIsMeasuredCooked,
  measuredFormOf,
  measuredFormToKeep,
} from "./cookedForm";
import { standardPortionNote } from "./cookingFat";
import type { Ingredient } from "./ingredient";
import { Recipe, RecipeIngredient, withoutModelDecisions } from "./recipe";
import {
  acceptsReviewDecision,
  resolutionActionsForIssueKind,
  ReviewResolution,
} from "./reviewIssue";
import { detectUncertainCookedAmountReviewIssues } from "./reviewIssueDetection";
import { planReviewResolutions } from "./reviewResolutionPlan";

const line = (over: Partial<RecipeIngredient> = {}) =>
  RecipeIngredient.parse({
    ingredientId: "ing-ris",
    displayQuantity: 474,
    displayUnit: "ml",
    canonicalQuantity: 474,
    canonicalUnit: "ml",
    condition: "kokt",
    sourceLines: ["2 cups cooked rice"],
    ...over,
  });

describe("mengder målt ferdig kokt (#932)", () => {
  it.each([
    "2 cups cooked rice",
    "½ cup (120 g) cooked white rice",
    "1,5 dl kokt ris",
    "Cooked rice (leftover rice works well)",
    "3 cups precooked long-grain rice",
    "400 g ferdigkokt ris",
    "3 cups cooked, cooled rice",
    "3 cups cold, cooked rice",
    "3 cups cooked and cooled rice",
    "400 g kokt, kald ris",
    "1 cup (cooked) rice",
    "2 cups steamed jasmine rice",
    "300 g cooked spaghetti",
  ])("«%s» er målt kokt", (source) => {
    expect(lineIsMeasuredCooked(line({ sourceLines: [source] }))).toBe(true);
  });

  it.each([
    "1 cup rice, cooked",
    "200 g rice cooked in stock",
    "1 cup uncooked rice",
    "2 dl ukokt ris",
    "200 g pasta, kokt etter anvisning",
    "1 cup basmati rice, rinsed and cooked",
    "1 cup rice (cooked according to package directions)",
  ])("«%s» er målt tørr", (source) => {
    expect(measuredFormOf(line({ sourceLines: [source] }))).toBe("dry");
  });

  it.each([
    "2 cups day-old rice",
    "1 cup rice (cooked)",
    "1 cup rice",
    "3 cups rice, cooked and cooled",
    "1 cup uncooked rice (about 3 cups cooked)",
    "3 cups cooked rice (from 1 cup uncooked)",
    "200 g half-cooked rice",
  ])("«%s» med tilstanden kokt må avgjøres", (source) => {
    expect(measuredFormOf(line({ sourceLines: [source] }))).toBe("unknown");
  });

  it.each(["kokt, avkjølt", "ferdigkokt", "kald, kokt"])("tilstanden «%s» er kokt", (condition) => {
    expect(measuredFormOf(line({ condition }))).toBe("cooked");
  });

  it("sier bare tilstanden eller bare ordlyden at den er kokt, må det avgjøres", () => {
    expect(measuredFormOf(line({ sourceLines: undefined }))).toBe("unknown");
    expect(measuredFormOf(line({ condition: undefined }))).toBe("unknown");
    expect(measuredFormOf(line({ condition: "tørr" }))).toBe("unknown");
    const plain = { condition: undefined, sourceLines: ["2 cups leftover rice"] };
    expect(measuredFormOf(line(plain))).toBe("unknown");
    expect(measuredFormOf(line({ ...plain, sourceLines: ["1 cup rice"] }))).toBe("dry");
    const both = ["1 cup uncooked rice", "2 cups cooked rice"];
    expect(measuredFormOf(line({ sourceLines: both }))).toBe("unknown");
  });

  it("en linje uten mengde er ikke målt kokt", () => {
    const without = RecipeIngredient.parse({
      ingredientId: "ing-ris",
      unspecifiedQuantity: true,
      condition: "kokt",
      sourceLines: ["2 cups cooked rice"],
    });
    expect(measuredFormOf(without)).toBe("dry");
  });

  it("en redigert linje uten kildens ordlyd beholder om mengden er målt kokt eller tørr", () => {
    expect(measuredFormToKeep(line())).toEqual({ measuredAs: "cooked" });
    const dry = line({ sourceLines: ["200 g rice, cooked"] });
    expect(measuredFormToKeep(dry)).toEqual({ measuredAs: "dry" });
    expect(measuredFormToKeep(line({ measuredAs: "dry" }))).toEqual({ measuredAs: "dry" });
    // Ikke avgjort, eller ingenting som tyder på kokt: ingenting å ta vare på.
    expect(measuredFormToKeep(line({ sourceLines: ["2 cups day-old rice"] }))).toEqual({});
    const plain = line({ condition: undefined, sourceLines: ["1 cup rice"] });
    expect(measuredFormToKeep(plain)).toEqual({});
  });

  it("en standardporsjon er veid tørr, også når kilden skriver «cooked rice»", () => {
    const note = standardPortionNote("til servering", "Ris, polert, langkornet, tørr");
    const portion = line({ note, sourceLines: ["cooked rice, to serve"] });
    expect(lineIsMeasuredCooked(portion)).toBe(false);
  });

  it("gir ingen omregning for en vare uten tall for den kokte varen", () => {
    const cookedForm = { dryFraction: 0.32, densityGramPerMl: 0.73 };
    expect(cookedFormOfLine(line(), { cookedForm })).toBe(cookedForm);
    expect(cookedFormOfLine(line({ condition: "tørr" }), { cookedForm })).toBeUndefined();
    expect(cookedFormOfLine(line(), {})).toBeUndefined();
  });

  it("leseren ser at mengden er kokt, men bare én gang", () => {
    expect(lineFoodName(line(), "Ris")).toBe("Ris (kokt)");
    expect(lineFoodName(line({ condition: "tørr" }), "Ris")).toBe("Ris");
    expect(lineFoodName(line(), "Kokt ris")).toBe("Kokt ris");
    expect(lineFoodName(line({ note: "helst kokt dagen før" }), "Ris")).toBe("Ris");
  });
});

describe("avgjørelsen om mengden er målt før eller etter koking (#932)", () => {
  const TS = "2026-12-28T12:00:00.000Z";
  const recipe = Recipe.parse({
    id: "rec-1",
    title: "Stekt ris",
    slug: "stekt-ris",
    servings: 2,
    ingredients: [line({ sourceLines: ["2 cups day-old rice"] })],
    steps: ["Stek risen."],
    source: { id: "src-1", title: "Kilde", retrievedAt: TS, sourceType: "other" },
    status: "draft",
    createdAt: TS,
    updatedAt: TS,
  });
  const cookedForm = { dryFraction: 0.32, densityGramPerMl: 0.73 };
  const detect = (input: Recipe, facts: Partial<Ingredient> = { cookedForm }) =>
    detectUncertainCookedAmountReviewIssues(
      "kandidat",
      input,
      new Map([["ing-ris", { canonicalName: "Ris", ...facts }]]),
      TS,
    );
  const [issue] = detect(recipe);
  const decide = (structuredPayload: Record<string, unknown>) =>
    planReviewResolutions(
      recipe,
      [issue!],
      [
        ReviewResolution.parse({
          id: "res-1",
          issueId: issue!.id,
          action: "set_quantity",
          structuredPayload,
          createdAt: TS,
          updatedAt: TS,
        }),
      ],
      TS,
    );

  it("blir én sak som stopper publisering, bare for varer koden kan regne om", () => {
    expect(detect(recipe)).toHaveLength(1);
    expect(issue).toMatchObject({ kind: "uncertain_cooked_amount", severity: "blocker" });
    expect(resolutionActionsForIssueKind("uncertain_cooked_amount")).toEqual(["set_quantity"]);
    expect(acceptsReviewDecision("published", issue!)).toBe(true);
    expect(detect(recipe, {})).toEqual([]);
  });

  it.each(["cooked", "dry"])("svaret «%s» legges på linjen og meldes ikke igjen", (measuredAs) => {
    const plan = decide({ displayQuantity: 474, displayUnit: "ml", measuredAs });
    expect(plan.recipe.ingredients[0]).toEqual({ ...recipe.ingredients[0], measuredAs });
    expect(plan.requeue).toBe(true);
    expect(detect(plan.recipe)).toEqual([]);
    expect(withoutModelDecisions(plan.recipe).ingredients[0]).not.toHaveProperty("measuredAs");
  });

  it("innføres ikke uten svaret, eller med en annen mengde", () => {
    const same = { displayQuantity: 474, displayUnit: "ml" };
    expect(decide(same).outcomes[0]).toMatchObject({ applied: false });
    const other = { ...same, displayQuantity: 500, measuredAs: "dry" };
    expect(decide(other).outcomes[0]).toMatchObject({ applied: false });
  });
});
