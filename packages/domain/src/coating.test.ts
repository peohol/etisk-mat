import { describe, expect, it } from "vitest";
import {
  bindCoatingRoles,
  coatingFractions,
  adheringCoatingGrams,
  coatingMaterial,
  coatingProblem,
  isFishForCoating,
  undecidedCoatingPosition,
  withCoatingRoles,
  type CoatingLine,
} from "./coating";
import { planReviewResolutions } from "./reviewResolutionPlan";
import { Recipe, withoutModelDecisions } from "./recipe";
import { detectUncertainCoatingReviewIssues } from "./reviewIssueDetection";
import {
  matchChoicePayload,
  pendingReviewIssues,
  ReviewResolution,
  type ReviewIssue,
} from "./reviewIssue";

/*
 * Uavhengig fasit fra issue #869, regnet for hånd:
 *   Laksen: 672 g fisk, 130,35 g hvetemel, 19,5 g salt og 9 g pepper i melet, 59,25 g panko
 *     mel som fester seg: 672 × 0,045 = 30,24 g, altså 30,24 ÷ 130,35 = 0,23199 av melblandingen
 *     strø: 672 × 0,18 = 120,96 g, mer enn oppskriften har, så alt teller
 *   600 g fisk, 200 g mel, 200 g strø: 600 × 0,045 = 27 g og 600 × 0,18 = 108 g
 *   600 g fisk og bare 200 g strø: 600 × 0,23 = 138 g
 * Fra issue #919: lysingen, 200 g fisk vendt i 130 g strø med 27 g olje blandet inn
 *     strø: 200 × 0,23 = 46 g, altså 46 ÷ 130 = 0,35385; olje: 27 × 0,35385 = 9,554 g
 */
const TS = "2026-12-28T10:00:00.000Z";
const line = (role: CoatingLine["role"], grams: number | undefined, isFish = false) => ({
  role,
  grams,
  isFish,
});

describe("hvor mye av paneringen som fester seg (#869)", () => {
  it("regner laksen som fasiten, med salt og pepper som melet", () => {
    const [fish, flour, salt, pepper, panko] = coatingFractions([
      line("coated", 672, true),
      line("flour", 130.35),
      line("flour_mix", 19.5),
      line("flour_mix", 9),
      line("crumb", 59.25),
    ]);
    expect(fish).toBeUndefined();
    expect(130.35 * flour!).toBeCloseTo(30.24, 6);
    expect(19.5 * salt!).toBeCloseTo(4.524, 3);
    expect(9 * pepper!).toBeCloseTo(2.088, 3);
    expect(panko).toBe(1);
  });

  it("bruker mindre strø når det er mel under", () => {
    const both = coatingFractions([
      line("coated", 600, true),
      line("flour", 200),
      line("crumb", 200),
    ]);
    expect(200 * both[1]!).toBeCloseTo(27, 6);
    expect(200 * both[2]!).toBeCloseTo(108, 6);
    const crumbOnly = coatingFractions([line("coated", 600, true), line("crumb", 200)]);
    expect(200 * crumbOnly[1]!).toBeCloseTo(138, 6);
  });

  it("regner olje blandet i strøet med samme andel som strøet (#919)", () => {
    const [, bread, herbs, oil] = coatingFractions([
      line("coated", 200, true),
      line("crumb", 100),
      line("crumb", 30),
      line("crumb_mix", 27),
    ]);
    expect(100 * bread! + 30 * herbs!).toBeCloseTo(46, 6);
    expect(27 * oil!).toBeCloseTo(9.554, 3);
    // Vekten av oljen endrer ikke hvor mye strø som fester seg, og kan mangle.
    expect(
      coatingFractions([
        line("coated", 200, true),
        line("crumb", 130),
        line("crumb_mix", undefined),
      ])[1],
    ).toBeCloseTo(46 / 130, 6);
  });

  it("holder det som er blandet i melet og i strøet fra hverandre", () => {
    const [, , salt, , oil] = coatingFractions([
      line("coated", 600, true),
      line("flour", 200),
      line("flour_mix", 20),
      line("crumb", 200),
      line("crumb_mix", 20),
    ]);
    // Mel: 27 ÷ 200 = 0,135. Strø over mel: 108 ÷ 200 = 0,54.
    expect(20 * salt!).toBeCloseTo(2.7, 6);
    expect(20 * oil!).toBeCloseTo(10.8, 6);
  });

  it("er ukjent når maten eller paneringen mangler vekt, aldri 0 eller alt", () => {
    expect(coatingFractions([line("coated", undefined, true), line("flour", 200)])[1]).toBeNull();
    expect(coatingFractions([line("coated", 600, true), line("flour", undefined)])[1]).toBeNull();
    expect(coatingFractions([line("flour", 200)])[0]).toBeNull();
  });

  it("regner alt når maten ikke er bare fisk, for da finnes ingen kilde", () => {
    expect(coatingFractions([line("coated", 600), line("flour", 200)])[1]).toBe(1);
    expect(
      coatingFractions([line("coated", 600, true), line("coated", 100), line("crumb", 200)])[2],
    ).toBe(1);
  });

  it("skiller fisk fra skalldyr, bløtdyr og kjøtt", () => {
    const isFish = (canonicalName: string, category: "fisk_skalldyr" | "kjøtt") =>
      isFishForCoating({ canonicalName, category });
    expect(isFish("Laks", "fisk_skalldyr")).toBe(true);
    expect(isFish("Rødspette, filet", "fisk_skalldyr")).toBe(true);
    expect(isFish("Reker", "fisk_skalldyr")).toBe(false);
    expect(isFish("Blåskjell", "fisk_skalldyr")).toBe(false);
    expect(isFish("Svinekjøtt", "kjøtt")).toBe(false);
  });
});

const NAMES = new Map(
  Object.entries({
    laks: "Laks",
    mel: "Hvetemel, siktet",
    salt: "Salt",
    panko: "Panko",
    griljer: "Griljermel",
  }).map(([id, canonicalName]) => [id, { canonicalName }]),
);
const ingredient = (ingredientId: string, grams: number, extra: object = {}) => ({
  ingredientId,
  displayQuantity: grams,
  displayUnit: "g",
  canonicalQuantity: grams,
  canonicalUnit: "g",
  ...extra,
});
const recipeWith = (steps: string[], ingredients: object[] = LINES) =>
  Recipe.parse({
    id: "laks",
    title: "Laks",
    slug: "laks",
    servings: 4,
    ingredients,
    steps,
    source: {
      id: "src",
      sourceType: "manual_entry",
      title: "Testkilde",
      retrievedAt: TS,
      retrievalMethod: "manual",
      reliabilityTier: "unknown",
    },
    isExampleData: false,
    createdAt: TS,
    updatedAt: TS,
  });
const LINES = [
  ingredient("laks", 600),
  ingredient("mel", 200),
  ingredient("salt", 10),
  ingredient("panko", 200),
];
const STEP = "Vend laksen først i melblandingen, så i sitronsaften og til slutt i pankoen.";
const ROLES = [
  { position: 0, ingredientId: "laks", role: "coated" },
  { position: 1, ingredientId: "mel", role: "flour" },
  { position: 2, ingredientId: "salt", role: "flour_mix" },
  { position: 3, ingredientId: "panko", role: "crumb" },
] as const;

describe("spørsmålet om panering (#869)", () => {
  it.each([
    STEP,
    "Vend fiskestykkene i mel.",
    "Dypp filetene i egg og deretter i panko.",
    "Rull bitene i griljermelet.",
    "Paner fisken og stek den i smør.",
    "Vend fisken i en blanding av mel, salt og pepper.",
    "Vend fisken i en blanding av salt, nykvernet pepper og mel.",
    "Vend fisken i en dyp tallerken med hvetemel.",
  ])("stilles når trinnet sier «%s»", (step) => {
    expect(undecidedCoatingPosition(recipeWith([step]), NAMES)).toBe(1);
  });

  it.each([
    "Vend inn melet til røren er glatt.",
    "Vend melet i røren.",
    "Bland mel, salt og vann i en bolle.",
    "Vend laksen i marinaden. Rør inn melet.",
    "Vend laksen i melken.",
    "Vend laksen i en blanding av olje, salt og pepper. Bland mel og vann.",
  ])("stilles ikke når trinnet sier «%s»", (step) => {
    expect(undecidedCoatingPosition(recipeWith([step]), NAMES)).toBeUndefined();
  });

  it("det som fester seg på fisken, regnes i hele gram (#1125)", () => {
    // 672 × 4,5 % = 30,24; 672 × 23 % = 154,56; 672 × 18 % = 120,96.
    expect(adheringCoatingGrams("flour", 672)).toBe(30);
    expect(adheringCoatingGrams("crumb", 672)).toBe(155);
    expect(adheringCoatingGrams("crumbOverFlour", 672)).toBe(121);
    expect(adheringCoatingGrams("flour", 0)).toBeNull();
    expect(adheringCoatingGrams("flour", 10)).toBeNull();
  });

  it("kjenner igjen mel og strø på navnet", () => {
    expect(coatingMaterial("Hvetemel, siktet")).toBe("flour");
    expect(coatingMaterial("Maisstivelse")).toBe("flour");
    expect(coatingMaterial("Griljermel")).toBe("crumb");
    expect(coatingMaterial("Panko")).toBe("crumb");
    expect(coatingMaterial("Karamell")).toBeNull();
  });

  it("stilles ikke for et anslag av det som fester seg (#1125), men fortsatt for strøet kilden oppgir", () => {
    const estimated = { ...ingredient("mel", 27), note: "anslått mengde; til å vende laksen i" };
    const [fish, , salt, panko] = recipeWith([STEP]).ingredients;
    const withPanko = [fish!, estimated, salt!, panko!] as typeof LINES;
    expect(undecidedCoatingPosition(recipeWith([STEP], withPanko), NAMES)).toBe(3);
    expect(
      undecidedCoatingPosition(recipeWith([STEP], withPanko.slice(0, 3)), NAMES),
    ).toBeUndefined();
  });

  it("stilles på nytt når avgjørelsen er blitt ufullstendig, men ellers bare én gang", () => {
    const decided = withCoatingRoles(recipeWith([STEP]).ingredients, ROLES);
    expect(undecidedCoatingPosition(recipeWith([STEP], decided), NAMES)).toBeUndefined();
    expect(undecidedCoatingPosition(recipeWith([STEP], decided.slice(1)), NAMES)).toBe(0);
    const none = withCoatingRoles(recipeWith([STEP]).ingredients, [{ position: 1, role: "none" }]);
    expect(undecidedCoatingPosition(recipeWith([STEP], none), NAMES)).toBeUndefined();
  });

  it("krever mat og mel eller strø, og én rolle per linje", () => {
    expect(coatingProblem(ROLES)).toBeNull();
    expect(coatingProblem(ROLES.slice(1))).toContain("maten");
    expect(coatingProblem([ROLES[0]])).toContain("mel eller strø");
    expect(coatingProblem([ROLES[0], ROLES[2], ROLES[3]])).toContain("melet");
    const oil = { position: 4, role: "crumb_mix" } as const;
    expect(coatingProblem([...ROLES, oil])).toBeNull();
    expect(coatingProblem([ROLES[0], ROLES[1], oil])).toContain("strøet");
    expect(coatingProblem([...ROLES, { position: 0, role: "crumb" }])).toContain("én rolle");
    expect(coatingProblem([...ROLES, { position: 9, role: "none" }])).not.toBeNull();
  });
});

describe("avgjørelsen set_coating (#869)", () => {
  const recipe = recipeWith([STEP]);
  const [issue] = detectUncertainCoatingReviewIssues("kandidat", recipe, NAMES, TS);
  const decide = (
    issueId: string,
    action: ReviewResolution["action"],
    structuredPayload?: Record<string, unknown>,
  ) =>
    ReviewResolution.parse({
      id: crypto.randomUUID(),
      issueId,
      action,
      structuredPayload,
      createdAt: TS,
      updatedAt: TS,
    });
  const coat = (roles: Parameters<typeof bindCoatingRoles>[1], from = recipe) =>
    decide(issue!.id, "set_coating", { assignments: bindCoatingRoles(from.ingredients, roles) });
  const planFor = (roles: Parameters<typeof bindCoatingRoles>[1], target = recipe) =>
    planReviewResolutions(target, [issue!], [coat(roles)], TS);
  /** Sakene agentene får i køen når oppskriften er kjørt på nytt, med avgjørelsen fortsatt lagret. */
  const pendingAfter = (after: Recipe, decision: ReviewResolution) =>
    pendingReviewIssues(detectUncertainCoatingReviewIssues("kandidat", after, NAMES, TS), [
      decision,
    ]).map(({ kind }) => kind);

  it("lagrer bare rollene, og ber om ny skåring", () => {
    expect(issue).toMatchObject({
      kind: "uncertain_coating",
      severity: "blocker",
      linePosition: 1,
    });
    const plan = planFor([...ROLES]);
    expect(plan.requeue).toBe(true);
    expect(plan.recipe.ingredients.map(({ coating }) => coating)).toEqual([
      { role: "coated" },
      { role: "flour" },
      { role: "flour_mix" },
      { role: "crumb" },
    ]);
  });

  it("gjelder ikke når en av linjene er byttet, eller rollene ikke henger sammen", () => {
    const swapped = recipeWith([STEP], [ingredient("torsk", 600), ...LINES.slice(1)]);
    expect(planFor([...ROLES], swapped).resolvedIssueIds).toEqual([]);
    expect(planFor([ROLES[0]]).resolvedIssueIds).toEqual([]);
  });

  it.each([
    ["før", true, 0],
    ["etter", false, 1],
  ])(
    "låser ikke oppskriften når en annen linje byttes %s paneringen i samme runde",
    (_when, swapFirst, applied) => {
      const swap = decide(
        "bytt",
        "choose_match",
        matchChoicePayload("griljer", { ingredientId: "panko" }),
      );
      const crumbs: ReviewIssue = {
        ...issue!,
        id: "bytt",
        kind: "uncertain_ingredient_match",
        linePosition: 3,
        ingredientId: "panko",
      };
      const decision = coat(ROLES);
      const plan = planReviewResolutions(
        recipe,
        swapFirst ? [crumbs, issue!] : [issue!, crumbs],
        swapFirst ? [swap, decision] : [decision, swap],
        TS,
      );
      expect(plan.recipe.ingredients[3]?.ingredientId).toBe("griljer");
      expect(plan.resolvedIssueIds.filter((id) => id === issue!.id)).toHaveLength(applied);
      // Ble avgjørelsen hoppet over, må saken tilbake i køen. Ellers er den avgjort.
      expect(pendingAfter(plan.recipe, decision)).toEqual(applied ? [] : ["uncertain_coating"]);
      expect(pendingAfter(recipe, decision)).toEqual([]);
    },
  );

  it("må avgjøres på nytt når en linje er fjernet", () => {
    const decided = withCoatingRoles(recipe.ingredients, ROLES);
    const without = (position: number, lines = decided) =>
      recipeWith(
        [STEP],
        lines.filter((_line, index) => index !== position),
      );
    // Fisken er borte, så avgjørelsen er ufullstendig, og linjene har flyttet seg.
    expect(pendingAfter(without(0), coat(ROLES))).toEqual(["uncertain_coating"]);
    // Linjen ble fjernet før avgjørelsen ble tatt i bruk.
    expect(pendingAfter(without(3, recipe.ingredients), coat(ROLES))).toEqual([
      "uncertain_coating",
    ]);
  });

  it("skiller to linjer med samme ingrediens på kildelinjen", () => {
    const salt = (source: string) => ingredient("salt", 10, { sourceLines: [source] });
    const [fish, flour, , crumbs] = LINES;
    const twoSalts = [fish!, flour!, salt("1 ts salt til melet"), crumbs!, salt("Salt på fisken")];
    const before = recipeWith([STEP], twoSalts);
    const swapped = recipeWith([STEP], [fish!, flour!, twoSalts[4]!, crumbs!, twoSalts[2]!]);
    const decision = coat(ROLES, before);
    expect(pendingAfter(before, decision)).toEqual([]);
    expect(pendingAfter(swapped, decision)).toEqual(["uncertain_coating"]);
    expect(planReviewResolutions(swapped, [issue!], [decision], TS).resolvedIssueIds).toEqual([]);
  });

  it("kan aldri settes av en modell", () => {
    const decided = recipeWith([STEP], withCoatingRoles(recipe.ingredients, ROLES));
    for (const line of withoutModelDecisions(decided).ingredients) {
      expect(line).not.toHaveProperty("coating");
    }
  });
});
