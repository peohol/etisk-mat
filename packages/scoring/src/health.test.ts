import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient, Score } from "@etisk-mat/domain";
import { healthScore } from "./index";
import type { IngredientScoringInput } from "./index";

const ING_ID = "ing-1";
const TS = "2026-06-01T00:00:00.000Z";

const SOURCE = {
  id: "src-1",
  sourceType: "manual_entry",
  title: "Testkilde (fixture)",
  retrievedAt: TS,
  retrievalMethod: "manual",
  reliabilityTier: "unknown",
};

function makeIngredient(overrides: Record<string, unknown> = {}): Ingredient {
  return Ingredient.parse({
    id: ING_ID,
    canonicalName: "Testingrediens",
    slug: "testingrediens",
    category: "annet",
    evidenceIds: [],
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  });
}

function nutrient(
  unit: string,
  value: number,
  overrides: Record<string, unknown> = {},
): EvidenceItem {
  return EvidenceItem.parse({
    id: `ev-${unit}-${value}`,
    subjectType: "ingredient",
    subjectId: ING_ID,
    claim: `${unit} per 100 g`,
    dimension: "health",
    value,
    valueUnit: unit,
    valueBasis: "per_100g",
    source: SOURCE,
    confidence: 0.8,
    retrievedAt: TS,
    ...overrides,
  });
}

function run(evidence: EvidenceItem[], ingredientOverrides: Record<string, unknown> = {}) {
  const input: IngredientScoringInput = { ingredient: makeIngredient(ingredientOverrides), evidence };
  // Fast tidsstempel for determinisme i test (default i produksjon er faktisk tidspunkt).
  return healthScore(input, { computedAt: TS });
}

describe("healthScore (health@0.1.0)", () => {
  it("produserer en gyldig Score med riktig versjon/dimensjon/grunnlag", () => {
    const score = run([nutrient("g_fiber", 5)]);
    expect(() => Score.parse(score)).not.toThrow();
    expect(score.dimension).toBe("health");
    expect(score.subjectType).toBe("ingredient");
    expect(score.subjectId).toBe(ING_ID);
    expect(score.formulaVersion).toBe("health@0.2.0");
    expect(score.basis).toBe("per_100g");
    expect(score.dataVersion).toBeDefined();
    expect(score.isExampleData).toBe(true);
  });

  it("fiber og protein løfter skåren over baseline (50)", () => {
    const score = run([nutrient("g_fiber", 5), nutrient("g_protein", 4)]);
    expect(score.value).toBeGreaterThan(50);
    // 50 + min(5*4,30) + min(4*3,30) = 50 + 20 + 12 = 82
    expect(score.value).toBeCloseTo(82, 6);
  });

  it("høyt salt trekker skåren under baseline", () => {
    const score = run([nutrient("g_salt", 2)]);
    expect(score.value).toBeLessThan(50);
    // 50 - min(2*15,60) = 50 - 30 = 20
    expect(score.value).toBeCloseTo(20, 6);
  });

  it("sukker trekker skåren ned", () => {
    const score = run([nutrient("g_sugar", 5)]);
    expect(score.value).toBeLessThan(50);
    // 50 - min(5*2,30) = 50 - 10 = 40
    expect(score.value).toBeCloseTo(40, 6);
  });

  it("mettet fett trekker skåren ned", () => {
    const score = run([nutrient("g_saturated_fat", 5)]);
    expect(score.value).toBeLessThan(50);
    // 50 - min(5*3,30) = 50 - 15 = 35
    expect(score.value).toBeCloseTo(35, 6);
  });

  it("manglende data gir lav confidence og baseline-verdi", () => {
    const score = run([]);
    expect(score.value).toBe(50);
    expect(score.confidence).toBeLessThan(0.2);
    expect(score.confidence).toBe(0);
  });

  it("ignorerer EvidenceItem med feil subjectId", () => {
    const score = run([nutrient("g_fiber", 10, { subjectId: "annen-ingrediens" })]);
    expect(score.value).toBe(50); // fiber ble ikke brukt
    expect(score.explanation.factors).toHaveLength(0);
  });

  it("ignorerer EvidenceItem med feil valueBasis", () => {
    const score = run([nutrient("g_fiber", 10, { valueBasis: "per_serving" })]);
    expect(score.value).toBe(50);
    expect(score.explanation.factors).toHaveLength(0);
  });

  it("ignorerer EvidenceItem med feil dimensjon", () => {
    const score = run([nutrient("g_fiber", 10, { dimension: "environment" })]);
    expect(score.value).toBe(50);
  });

  it("clamper skåren til [1, 100]", () => {
    const floor = run([nutrient("g_salt", 100)]); // 50 - 60 (tak) = -10 → 1
    expect(floor.value).toBe(1);
    const ceil = run([nutrient("g_fiber", 100), nutrient("g_protein", 100)]); // 50 + 30 + 30 = 110 → 100
    expect(ceil.value).toBe(100);
  });

  it("forklaringen lister brukte og manglende variabler", () => {
    const score = run([nutrient("g_fiber", 5), nutrient("g_protein", 4)]);
    const labels = score.explanation.factors.map((f) => f.label);
    expect(labels).toContain("Fiber (per 100 g)");
    expect(labels).toContain("Protein (per 100 g)");
    expect(score.explanation.evidenceIds).toContain("ev-g_fiber-5");
    expect(score.explanation.evidenceIds).toContain("ev-g_protein-4");
    // salt mangler → skal nevnes i forbehold
    expect(score.explanation.caveats.some((c) => c.toLowerCase().includes("salt"))).toBe(true);
  });

  it("full dekning (fem variabler) gir høyere confidence enn delvis dekning", () => {
    const partial = run([nutrient("g_fiber", 5)]);
    const full = run([
      nutrient("g_fiber", 5),
      nutrient("g_protein", 4),
      nutrient("g_salt", 1),
      nutrient("g_sugar", 2),
      nutrient("g_saturated_fat", 1),
    ]);
    expect(full.confidence).toBeGreaterThan(partial.confidence);
    // full dekning (5/5) × snitt-confidence 0.8
    expect(full.confidence).toBeCloseTo(0.8, 6);
    // delvis (1/5) × 0.8
    expect(partial.confidence).toBeCloseTo(0.16, 6);
  });

  it("computedAt: default er faktisk tidspunkt, option respekteres", () => {
    const withOption = healthScore({ ingredient: makeIngredient(), evidence: [] }, { computedAt: TS });
    expect(withOption.computedAt).toBe(TS);
    const withDefault = healthScore({ ingredient: makeIngredient(), evidence: [] });
    // Skal IKKE være det faste eksempel-tidsstempelet; skal være et gyldig nylig tidspunkt.
    expect(withDefault.computedAt).not.toBe("2026-06-06T00:00:00.000Z");
    expect(Number.isNaN(Date.parse(withDefault.computedAt))).toBe(false);
  });

  it("confidence påvirkes av EvidenceItem.confidence", () => {
    const high = run([
      nutrient("g_fiber", 5, { confidence: 0.9 }),
      nutrient("g_protein", 4, { confidence: 0.9 }),
      nutrient("g_salt", 1, { confidence: 0.9 }),
    ]);
    const low = run([
      nutrient("g_fiber", 5, { confidence: 0.3 }),
      nutrient("g_protein", 4, { confidence: 0.3 }),
      nutrient("g_salt", 1, { confidence: 0.3 }),
    ]);
    expect(high.confidence).toBeGreaterThan(low.confidence);
  });
});
