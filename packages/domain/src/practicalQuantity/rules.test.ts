import { describe, expect, it } from "vitest";
import { IngredientQuantityRule, lineQuantityRule, RecipeQuantityRule } from "./rules";

const LINE = { ingredientId: "ing-a", category: "grønnsak" } as const;
const own: IngredientQuantityRule = { name: "A", sensitivity: "very_low", basis: "judged" };

describe("lineQuantityRule", () => {
  it("lar unntaket i oppskriften gå foran ingrediensen, som går foran kategorien", () => {
    expect(lineQuantityRule(LINE, undefined, undefined)).toMatchObject({
      tolerance: { up: 0.2, down: 0.2 },
      isDefault: true,
    });
    expect(lineQuantityRule(LINE, own, undefined).tolerance).toEqual({ up: 0.3, down: 0.3 });
    const recipe: RecipeQuantityRule = {
      title: "R",
      precision: true,
      lines: { "ing-a": { sensitivity: "moderate", reason: "Smak" } },
    };
    expect(lineQuantityRule(LINE, own, recipe).tolerance).toEqual({ up: 0.1, down: 0.1 });
  });

  it("strammer inn alle linjer i en presisjonsrett og holder forholdet mellom dem", () => {
    expect(lineQuantityRule(LINE, own, { title: "Kake", precision: true })).toMatchObject({
      tolerance: { up: 0.05, down: 0.05 },
      precise: true,
      ratioGroup: 0,
    });
  });

  it("deler ikke fedd og blad uten at ingrediensen sier det", () => {
    const clove = { ...LINE, countedUnit: "fedd" };
    expect(lineQuantityRule(clove, own, undefined).divisible).toBe("whole");
    const halves = { ...own, counts: [{ unit: "fedd", divisible: "half" as const }] };
    expect(lineQuantityRule(clove, halves, undefined).divisible).toBe("half");
  });
});

describe("varer som kan telles når kilden måler i volum", () => {
  const counted = { ...own, counts: [{ unit: "stk", divisible: "half" as const }] };
  const isCountable = (line: object, rule = counted) =>
    lineQuantityRule({ ...LINE, ...line }, rule, undefined).countable === true;

  it("gjelder hele, ferske grønnsaker og frukter som telles i stk", () => {
    expect(isCountable({})).toBe(true);
    expect(isCountable({ condition: "fersk" })).toBe(true);
    expect(isCountable({}, { ...own, counts: [{ unit: "fedd", divisible: "half" }] })).toBe(false);
    expect(isCountable({ category: "kjøtt" })).toBe(false);
  });

  it("gjelder ikke hermetikk, kokt vare eller noe der en del er tatt bort", () => {
    expect(isCountable({ condition: "hermetisert" })).toBe(false);
    expect(isCountable({ condition: "kokt" })).toBe(false);
    expect(isCountable({ note: "uten frø" })).toBe(false);
  });
});

describe("formatet Kunnskap fyller ut", () => {
  const pack = (fields: object) =>
    IngredientQuantityRule.safeParse({ ...own, packs: [{ unit: "boks", ...fields }] }).success;

  it("krever strekkode på dokumenterte pakninger, og enten vekt eller volum", () => {
    expect(pack({ netGrams: 400, basis: "judged" })).toBe(true);
    expect(pack({ netGrams: 400, basis: "documented" })).toBe(false);
    expect(pack({ netGrams: 400, netMl: 400, basis: "judged" })).toBe(false);
    expect(pack({ netGrams: 240, drainedGrams: 400, basis: "judged" })).toBe(false);
  });

  it("avviser ukjente felter og unntak uten begrunnelse", () => {
    expect(IngredientQuantityRule.safeParse({ ...own, toleranse: 0.2 }).success).toBe(false);
    expect(
      RecipeQuantityRule.safeParse({ title: "R", lines: { "ing-a": { exact: true } } }).success,
    ).toBe(false);
  });
});
