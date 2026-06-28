import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient, Recipe } from "@etisk-mat/domain";
import { estimateRecipePricePerServing } from "./index";

const TS = "2026-06-01T00:00:00.000Z";

const SOURCE = {
  id: "src-1",
  sourceType: "manual_entry",
  title: "Testkilde (fixture)",
  retrievedAt: TS,
  retrievalMethod: "manual",
  reliabilityTier: "unknown",
};

function ing(id: string, opts: { density?: number } = {}): Ingredient {
  return Ingredient.parse({
    id,
    canonicalName: id,
    slug: id,
    category: "annet",
    ...(opts.density !== undefined ? { densityGramPerMl: opts.density } : {}),
    evidenceIds: [],
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  });
}

function price(
  ingredientId: string,
  value: number,
  basis: "per_100g" | "per_kg" = "per_100g",
): EvidenceItem {
  return EvidenceItem.parse({
    id: `ev-${ingredientId}-nok-${basis}`,
    subjectType: "ingredient",
    subjectId: ingredientId,
    claim: `pris ${basis}`,
    dimension: "price",
    value,
    valueUnit: "nok",
    valueBasis: basis,
    source: SOURCE,
    confidence: 0.8,
    retrievedAt: TS,
  });
}

function line(
  ingredientId: string,
  canonicalUnit: "g" | "ml",
  canonicalQuantity: number,
): Record<string, unknown> {
  return {
    ingredientId,
    displayQuantity: canonicalQuantity,
    displayUnit: canonicalUnit,
    canonicalQuantity,
    canonicalUnit,
    optional: false,
  };
}

function recipeOf(lines: Record<string, unknown>[], servings = 2): Recipe {
  return Recipe.parse({
    id: "recipe-1",
    title: "Testoppskrift",
    slug: "testoppskrift",
    servings,
    ingredients: lines,
    steps: ["Bland alt sammen."],
    source: SOURCE,
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  });
}

function run(
  lines: Record<string, unknown>[],
  ingredients: Ingredient[],
  evidence: EvidenceItem[],
  servings = 2,
) {
  const ingredientsById = new Map(ingredients.map((i) => [i.id, i] as const));
  const evidenceByIngredientId = new Map<string, EvidenceItem[]>();
  for (const e of evidence) {
    const sid = e.subjectId ?? "";
    const list = evidenceByIngredientId.get(sid) ?? [];
    list.push(e);
    evidenceByIngredientId.set(sid, list);
  }
  return estimateRecipePricePerServing({
    recipe: recipeOf(lines, servings),
    ingredientsById,
    evidenceByIngredientId,
  });
}

describe("estimateRecipePricePerServing", () => {
  it("beregner kostnad per porsjon fra per-100g-pris", () => {
    // 200 g × (5 / 100) = 10 nok totalt; / 2 porsjoner = 5 per porsjon.
    const r = run([line("a", "g", 200)], [ing("a")], [price("a", 5)], 2);
    expect(r.price?.nokPerServing).toBeCloseTo(5, 6);
    expect(r.price?.contributingLines).toBe(1);
    expect(r.price?.complete).toBe(true);
    expect(r.complete).toBe(true);
  });

  it("støtter per_kg-basis", () => {
    // 500 g × (40 / 1000) = 20 nok totalt; / 2 = 10 per porsjon.
    const r = run([line("a", "g", 500)], [ing("a")], [price("a", 40, "per_kg")], 2);
    expect(r.price?.nokPerServing).toBeCloseTo(10, 6);
  });

  it("gir en forklarbar per-ingrediens-oppdeling (lineItems)", () => {
    // a: 100 g × 2/100 = 2 nok; b: 300 g × 1/100 = 3 nok; / 2 porsjoner.
    const r = run(
      [line("a", "g", 100), line("b", "g", 300)],
      [ing("a"), ing("b")],
      [price("a", 2), price("b", 1)],
      2,
    );
    expect(r.lineItems).toHaveLength(2);
    const a = r.lineItems.find((i) => i.ingredientId === "a");
    expect(a).toMatchObject({ grams: 100, nokPerKg: 20, costTotalNok: 2, costPerServingNok: 1 });
    // Summen av per-porsjon-bidragene = totalt kr/porsjon.
    const sum = r.lineItems.reduce((acc, i) => acc + i.costPerServingNok, 0);
    expect(sum).toBeCloseTo(r.price?.nokPerServing ?? 0, 6);
  });

  it("summerer flere ingredienser", () => {
    // a: 100 g × 2/100 = 2; b: 300 g × 1/100 = 3 → 5 nok; / 2 = 2.5 per porsjon.
    const r = run(
      [line("a", "g", 100), line("b", "g", 300)],
      [ing("a"), ing("b")],
      [price("a", 2), price("b", 1)],
      2,
    );
    expect(r.price?.nokPerServing).toBeCloseTo(2.5, 6);
    expect(r.price?.complete).toBe(true);
  });

  it("servings påvirker kostnaden per porsjon", () => {
    const lines = [line("a", "g", 200)];
    const ingredients = [ing("a")];
    const evidence = [price("a", 5)];
    expect(run(lines, ingredients, evidence, 2).price?.nokPerServing).toBeCloseTo(5, 6);
    expect(run(lines, ingredients, evidence, 5).price?.nokPerServing).toBeCloseTo(2, 6);
  });

  it("ml + tetthet inngår i massegrunnlaget", () => {
    // 200 ml × 0.9 = 180 g; × (10/1000) = 1.8 nok; / 2 = 0.9 per porsjon.
    const r = run(
      [line("a", "ml", 200)],
      [ing("a", { density: 0.9 })],
      [price("a", 10, "per_kg")],
      2,
    );
    expect(r.totalResolvedMassGrams).toBeCloseTo(180, 6);
    expect(r.price?.nokPerServing).toBeCloseTo(0.9, 6);
  });

  it("manglende masse gir delsum og caveat", () => {
    const r = run(
      [line("a", "g", 100), line("b", "ml", 100)], // b uten tetthet
      [ing("a"), ing("b")],
      [price("a", 2), price("b", 3)],
      2,
    );
    expect(r.complete).toBe(false);
    expect(r.massCoverage).toBeCloseTo(0.5, 6);
    expect(r.unresolvedMassLines[0]?.ingredientId).toBe("b");
    expect(r.price?.nokPerServing).toBeCloseTo(1, 6); // bare a: 100×2/100 /2
    expect(r.caveats.some((c) => c.toLowerCase().includes("ufullstendig massegrunnlag"))).toBe(
      true,
    );
  });

  it("manglende prisbevis på en linje gir delsum uten å kaste", () => {
    const r = run(
      [line("a", "g", 100), line("b", "g", 100)],
      [ing("a"), ing("b")],
      [price("a", 2)], // b mangler pris
      2,
    );
    expect(r.resolvedLines).toBe(2);
    expect(r.price?.contributingLines).toBe(1);
    expect(r.price?.complete).toBe(false);
    expect(r.caveats.some((c) => c.includes("nok") && c.toLowerCase().includes("delsum"))).toBe(
      true,
    );
  });

  it("ingen prisbevis i det hele tatt gir ingen kostnad + caveat", () => {
    const r = run([line("a", "g", 100)], [ing("a")], [], 2);
    expect(r.price).toBeUndefined();
    expect(r.complete).toBe(false);
    expect(r.caveats.some((c) => c.toLowerCase().includes("ingen prisbevis"))).toBe(true);
  });

  it("kaster ikke når ingen linje får masse", () => {
    const r = run([line("ukjent", "g", 100)], [], []);
    expect(r.resolvedLines).toBe(0);
    expect(r.price).toBeUndefined();
    expect(r.complete).toBe(false);
    expect(r.caveats.some((c) => c.toLowerCase().includes("ingen linjer fikk masse"))).toBe(true);
  });
});
