import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient } from "@etisk-mat/domain";
import { composeRecipeEthicsV2 } from "./recipeEthicsV2";
import { computeRecipeWelfareV2, type RecipeWelfareLineV2 } from "./recipeWelfareV2";
import { BORROWED_WELFARE, SOURCE_ANIMAL_WELFARE } from "./sourceAnimalWelfare";
import { calorieWeightedWelfare, WELFARE_POLICY, type WelfarePolicy } from "./welfarePolicy";
import { welfareValueOfSubscores } from "./welfareV1";

/**
 * Dyrevelferd når ingredienser mangler data (#756). Fasiten er regnet for hånd i saken, fra vekt og kalorier i
 * oppskriftene og de publiserte rubrikkene, og kontrollert av en agent til uten å se tallene først.
 */

const TS = "2026-12-26T00:00:00.000Z";
const SOURCE = { id: "src-1", sourceType: "manual_entry", title: "Test", retrievedAt: TS };

type LineOptions = {
  category?: Ingredient["category"];
  /** `wq_health` alene gir ingrediensen denne velferdsskåren. */
  welfare?: number;
  /** Dokumentert animalsk andel av kaloriene. */
  share?: number;
  massGrams?: number | undefined;
  kcalPer100g?: number | undefined;
};

/** En linje med `calories` kcal (100 g), hvis ikke vekt eller kalorier er satt. */
function line(name: string, calories: number, options: LineOptions = {}): RecipeWelfareLineV2 {
  const id = `ing-${name.toLowerCase()}`;
  const evidence = (unit: string, value: number, claim = unit) =>
    EvidenceItem.parse({
      id: `ev-${id}-${unit}`,
      subjectType: "ingredient",
      subjectId: id,
      claim,
      dimension: "welfare",
      value,
      valueUnit: unit,
      valueBasis: "absolute",
      source: SOURCE,
      confidence: 0.35,
      retrievedAt: TS,
    });
  return {
    ingredientId: id,
    ingredient: Ingredient.parse({
      id,
      canonicalName: name,
      slug: id,
      category: options.category ?? "grønnsak",
      createdAt: TS,
      updatedAt: TS,
    }),
    massGrams: "massGrams" in options ? options.massGrams : 100,
    kcalPer100g: "kcalPer100g" in options ? options.kcalPer100g : calories,
    evidence: [
      ...(options.welfare === undefined ? [] : [evidence("wq_health", options.welfare)]),
      ...(options.share === undefined
        ? []
        : [
            evidence(
              "animal_calorie_share",
              options.share,
              "Bare eggeplommen i majonesen teller som animalsk.",
            ),
          ]),
    ],
  };
}
const honey = (calories: number, options: LineOptions = {}) =>
  line("Honning", calories, { category: "tørrvarer_bakevarer", ...options });
const gelatin = (calories: number) =>
  line("Gelatin", calories, { category: "tørrvarer_bakevarer" });
const plants = (calories: number) => line("Tomat", calories);

function score(
  lines: RecipeWelfareLineV2[],
  {
    health = 75,
    environment = 75,
    policy,
  }: Partial<Record<"health" | "environment", number>> & {
    policy?: WelfarePolicy;
  } = {},
) {
  const ethicsValueOf = (welfareValue: number) =>
    composeRecipeEthicsV2({
      healthValue: health,
      environmentValue: environment,
      welfareValue,
      healthConfidence: 1,
      environmentConfidence: 1,
      welfareConfidence: 1,
    }).value;
  const result = computeRecipeWelfareV2(lines, {
    computedAt: TS,
    recipeId: "recipe-1",
    recipeIsExampleData: false,
    massCoverage: 1,
    ethicsValueOf,
    ...(policy ? { policy } : {}),
  });
  const value = result.assessed ? result.score.value : undefined;
  return {
    result,
    step: result.assessed ? result.gap?.step : undefined,
    welfare: value,
    ethics: value === undefined ? undefined : ethicsValueOf(value),
    notices: result.assessed ? result.score.explanation.notices : undefined,
    confidence: result.assessed ? result.score.confidence : undefined,
  };
}

const TIMATIM = { health: 74.35, environment: 72.83 };
const timatim = [plants(362.95 - 23.25), honey(23.25)];
const COLESLAW = { health: 78.01, environment: 80.92 };
const mayonnaise = line("Majones", 401.85, {
  category: "sauser_smakstilsetninger",
  welfare: 62,
  share: 20.1 / 705,
});
const coleslaw = [plants(764.35 - 401.85), mayonnaise];

describe("fasiten fra #756", () => {
  it("timatim fitfit: honningen gir 11,2 % nedgang i verste fall og låner fra egg og melk", () => {
    const scored = score(timatim, TIMATIM);
    expect(scored.step).toBe("borrowed");
    // Den lånte delen er med i skåren og sier det selv, så leseren ikke får høre at den mangler.
    const lent = scored.result.assessed ? scored.result.score.explanation.factors : [];
    expect(lent.filter(({ borrowed }) => borrowed)).toHaveLength(1);
    expect(lent.find(({ borrowed }) => borrowed)?.value).toBeUndefined();
    expect(scored.welfare).toBeCloseTo(96.99, 2);
    expect(scored.ethics).toBeCloseTo(81.01, 2);
    expect(scored.confidence).toBeCloseTo(0.18, 10);
    expect(scored.notices).toEqual([
      "Vi mangler data om dyrevelferd for honning. Skåren er lånt fra egg og melk.",
    ]);
    const gap = scored.result.assessed ? scored.result.gap : undefined;
    expect(gap?.worstCaseDrop.welfare).toBeCloseTo(0.112, 3);
    expect(gap?.worstCaseDrop.ethics).toBeCloseTo(0.041, 3);
  });

  it("coleslaw: bare eggeplommen i majonesen teller", () => {
    const scored = score(coleslaw, COLESLAW);
    expect(scored.step).toBeUndefined();
    expect(scored.welfare).toBeCloseTo(99.36, 1);
    expect(scored.ethics).toBeCloseTo(86.0, 2);
    expect(scored.notices).toEqual(["Bare eggeplommen i majonesen teller som animalsk."]);
    // Leseren skal høre om høna, ikke om blandingen.
    const factors = scored.result.assessed ? scored.result.score.explanation.factors : [];
    expect(
      factors.map(({ label, value, animalPartOnly }) => [label, value, animalPartOnly]),
    ).toEqual([
      ["Plantebaserte ingredienser", 100, undefined],
      ["Majones (bare den animalske delen)", 62, true],
    ]);
  });

  // Fasit fra #928: resten av retten har 1492 kcal og 64,13, og 160 g challah har 408 kcal. Hele brødet som
  // lånt egg gir 100·((1492·√0,6413 + 408·√0,582)/1900)² = 62,83. Er 17,18 % av kaloriene egg med 62, får brødet
  // 100·(0,8282 + 0,1718·√0,62)² = 92,83 og retten 69,85.
  it("fiskegryten: challah hever skåren når bare egget teller, og leseren får vite det når andelen er ukjent", () => {
    const stew = line("Torsk", 1492, { category: "kjøtt", welfare: 64.13 });
    const challah = (options: LineOptions) =>
      line("Challah", 408, { category: "korn", ...options });
    expect(score([stew, challah({ welfare: 62, share: 0.1718 })]).welfare).toBeCloseTo(69.85, 2);

    const unknown = score([stew, challah({})]);
    expect(unknown.welfare).toBeCloseTo(62.83, 1);
    expect(unknown.notices).toEqual([
      "Vi mangler data om dyrevelferd for challah. Skåren er lånt fra egg og melk.",
      "Vi vet ikke hvor stor del av challah som er animalsk, så alt teller som animalsk. Skåren kan være for lav.",
    ]);
    // Merknaden gjelder også når dyret er kjent og bare andelen mangler.
    expect(score([stew, challah({ welfare: 62 })]).notices).toEqual([unknown.notices![1]]);
  });

  // Fasit fra tabellen i #760, regnet for hånd: 100·(del·√0,5175 + (1 − del))².
  it.each([
    [0.25, 86.5],
    [0.5, 73.9],
    [0.75, 62.3],
  ])("en rett der storfekjøtt er %d av kaloriene, får %d", (share, expected) => {
    const beef = welfareValueOfSubscores(SOURCE_ANIMAL_WELFARE.storfe.subscores);
    const value = calorieWeightedWelfare([
      { calories: 1000 * share, welfare: beef },
      { calories: 1000 * (1 - share), welfare: 100 },
    ]);
    expect(value).toBeCloseTo(expected, 1);
  });

  // Kjøtt: 36,55, 45, 46,5, 49,45, 51,75, 56,75 og 57,9. Den midterste er gris.
  it("medianene er 58,2 og 49,45, og sau og lam teller som ett dyr", () => {
    expect(BORROWED_WELFARE.egg_dairy.value).toBeCloseTo(58.2, 10);
    expect(BORROWED_WELFARE.meat.value).toBeCloseTo(49.45, 10);
    expect(BORROWED_WELFARE.meat.animals).toEqual([
      "sau",
      "geit",
      "gris",
      "slaktekylling",
      "kalkun",
      "and",
      "storfe",
    ]);
    expect(BORROWED_WELFARE.egg_dairy.confidence).toBeCloseTo(0.18, 10);
    expect(BORROWED_WELFARE.meat.confidence).toBeCloseTo(0.18, 10);
  });
});

describe("andre svar på spørsmålet kan velges som innstilling", () => {
  it("bare etikken avgjør: timatim fitfit regnes uten honningen (100 og 81,88)", () => {
    const policy: WelfarePolicy = { ...WELFARE_POLICY, decidingScores: ["ethics"] };
    const scored = score(timatim, { ...TIMATIM, policy });
    expect(scored.step).toBe("excluded");
    expect(scored.welfare).toBe(100);
    expect(scored.ethics).toBeCloseTo(81.88, 2);
    expect(score(coleslaw, { ...COLESLAW, policy }).ethics).toBeCloseTo(86.0, 2);
  });

  it("hele varen teller: coleslaw får 78,89 og 79,33", () => {
    const policy: WelfarePolicy = { ...WELFARE_POLICY, compositeCounts: "whole_product" };
    const scored = score(coleslaw, { ...COLESLAW, policy });
    expect(scored.welfare).toBeCloseTo(78.89, 2);
    expect(scored.ethics).toBeCloseTo(79.33, 2);
    expect(scored.notices).toBeUndefined();
  });
});

describe("når trinnet velges", () => {
  it("2,8 % av kaloriene regnes uten, 2,9 % låner", () => {
    const small = score([plants(97.2), honey(2.8)]);
    expect(small.step).toBe("excluded");
    expect(small.welfare).toBe(100);
    expect(small.confidence).toBeCloseTo(0.972, 10);
    expect(small.notices).toEqual([
      "Skåren kan være litt for høy. Honning er ikke regnet med, fordi vi mangler data om dyrevelferd.",
    ]);
    expect(score([plants(97.1), honey(2.9)]).step).toBe("borrowed");
  });

  it("ingrediensene måles samlet: to på 2 % låner, én på 2 % regnes uten", () => {
    expect(score([plants(98), honey(2)]).step).toBe("excluded");
    const both = score([plants(96), honey(2), gelatin(2)]);
    expect(both.step).toBe("borrowed");
    expect(both.notices).toEqual([
      "Vi mangler data om dyrevelferd for honning. Skåren er lånt fra egg og melk.",
      "Vi mangler data om dyrevelferd for gelatin. Skåren er lånt fra andre kjøttslag.",
    ]);
  });

  it("flere ingredienser står i samme setning", () => {
    expect(score([plants(99), honey(0.5), gelatin(0.5)]).notices).toEqual([
      "Skåren kan være litt for høy. Honning og gelatin er ikke regnet med, fordi vi mangler data om dyrevelferd.",
    ]);
  });

  it("etikken alene kan utløse lånet, når verste fall utløser taket ved dyrevelferd under 20", () => {
    const lines = [line("Biff", 99, { category: "kjøtt", welfare: 20.2 }), honey(1)];
    const scored = score(lines, { health: 90, environment: 90 });
    const drop = scored.result.assessed ? scored.result.gap?.worstCaseDrop : undefined;
    expect(drop?.welfare).toBeLessThan(0.05);
    expect(drop?.ethics).toBeGreaterThan(0.05);
    expect(scored.step).toBe("borrowed");
  });

  it("mangler alle ingrediensene data, lånes det uten å dele på null", () => {
    const scored = score([honey(100)]);
    expect(scored.step).toBe("borrowed");
    expect(scored.welfare).toBeCloseTo(58.2, 10);
  });

  it("en ingrediens på to linjer gir samme skår som på én", () => {
    const split = score([plants(90), honey(4), honey(6)]);
    const whole = score([plants(90), honey(10)]);
    expect(split.welfare).toBeCloseTo(whole.welfare!, 10);
    expect(split.result.assessed && split.result.gap?.ingredientIds).toEqual(["ing-honning"]);
  });
});

describe("det lånte og målte blir aldri mer enn det er", () => {
  it.each([
    ["vekt", { massGrams: undefined }],
    ["kalorier", { kcalPer100g: undefined }],
  ])("ukjent %s gir «Ikke vurdert», aldri et tall", (_what, options) => {
    const { result } = score([plants(100), honey(10, options)]);
    expect(result).toMatchObject({
      kind: "unassessed_missing_calories",
      assessed: false,
      unassessedIngredientIds: ["ing-honning"],
    });
  });

  it("verste fall gir aldri veto, og et ekte kritisk funn gjør det fortsatt", () => {
    expect(score([plants(50), honey(50)]).result.criticalFlags).toEqual([]);
    const critical = score([
      line("Biff", 50, { category: "kjøtt", welfare: 10 }),
      plants(20),
      honey(30),
    ]);
    expect(critical.result.criticalFlagsByIngredient.map((f) => f.ingredientId)).toEqual([
      "ing-biff",
    ]);
  });

  it("den lånte skåren beskrives ikke som ingrediensens egen velferd", () => {
    const { result } = score(timatim);
    const factors = result.assessed ? result.score.explanation.factors : [];
    expect(factors.find(({ label }) => label === "Honning")).not.toHaveProperty("value");
  });
});
