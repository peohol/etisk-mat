import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient, Score } from "@etisk-mat/domain";
import { healthScoreV1 } from "./index";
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
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  });
}

function nutrient(unit: string, value: number, overrides: Record<string, unknown> = {}): EvidenceItem {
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
  return healthScoreV1(input, { computedAt: TS });
}

describe("healthScoreV1 (health@1.0.0)", () => {
  it("produserer en gyldig Score med riktig versjon/dimensjon/grunnlag", () => {
    const score = run([nutrient("g_fiber", 5)]);
    expect(() => Score.parse(score)).not.toThrow();
    expect(score.dimension).toBe("health");
    expect(score.formulaVersion).toBe("health@1.0.0");
    expect(score.basis).toBe("per_100g");
    expect(score.value).toBeGreaterThanOrEqual(1);
    expect(score.value).toBeLessThanOrEqual(100);
  });

  it("har en faktor per delskår (fem totalt), med vekter", () => {
    const score = run([nutrient("g_fiber", 5)]);
    expect(score.explanation.factors).toHaveLength(5);
    const totalWeight = score.explanation.factors.reduce((s, f) => s + (f.weight ?? 0), 0);
    expect(totalWeight).toBeCloseTo(1, 5);
  });

  it("re-normaliserer over tilgjengelige delskårer: ren næringstetthet gir den delskårens verdi", () => {
    // Kun fiber → bare næringstetthet tilgjengelig → value = næringstetthet-delskåren.
    // base 40 + min(10*5,35)=35 → 75.
    const score = run([nutrient("g_fiber", 10)]);
    expect(score.value).toBeCloseTo(75, 5);
  });

  it("kombinerer næringstetthet og belastning vektet (30 vs 25) når begge finnes", () => {
    // Næringstetthet: base 40 + fiber 4*5=20 → 60. Belastning: base 100 − salt 1*20=20 → 80
    // (sukker/mettet fett = 0, men kildebelagt). Re-normalisert: (30*60 + 25*80)/55 = 69.09...
    const score = run([
      nutrient("g_fiber", 4),
      nutrient("g_salt", 1),
      nutrient("g_sugar", 0),
      nutrient("g_saturated_fat", 0),
    ]);
    expect(score.value).toBeCloseTo(3800 / 55, 4);
  });

  it("dekning og confidence reflekterer andel av nominell vekt", () => {
    // Begge databærende delskårer (30+25=55 av 100) → coverage 0.55 × snitt-confidence 0.8 = 0.44.
    const score = run([
      nutrient("g_fiber", 4),
      nutrient("g_salt", 1),
      nutrient("g_sugar", 0),
      nutrient("g_saturated_fat", 0),
    ]);
    expect(score.confidence).toBeCloseTo(0.55 * 0.8, 5);
  });

  it("belastning krever ALLE tre negative næringsstoffene (ingen gunstig antakelse uten kilde)", () => {
    // Kun salt → belastning skal IKKE være tilgjengelig; bare næringstetthet driver verdien.
    const score = run([nutrient("g_fiber", 4), nutrient("g_salt", 0)]);
    expect(score.value).toBeCloseTo(60, 5); // ren næringstetthet (base 40 + 20)
    const burden = score.explanation.factors.find((f) => f.label === "Uheldig belastning");
    expect(burden?.note).toContain("Ikke tilgjengelig");
    expect(score.explanation.caveats.some((c) => c.includes("mangler"))).toBe(true);
  });

  it("uten helsedata: nedre grense og confidence 0, med tydelig forbehold", () => {
    const score = run([]);
    expect(score.value).toBe(1);
    expect(score.confidence).toBe(0);
    expect(score.explanation.caveats.some((c) => c.includes("Ingen helsedata"))).toBe(true);
  });

  it("merker de tre avanserte delskårene uten datagrunnlag som ikke tilgjengelig", () => {
    // Med både positiv og full negativ næring er næringstetthet + belastning tilgjengelige,
    // slik at nøyaktig de tre øvrige (prosessering/biotilgjengelighet/utfall) gjenstår.
    const score = run([
      nutrient("g_fiber", 5),
      nutrient("g_salt", 1),
      nutrient("g_sugar", 0),
      nutrient("g_saturated_fat", 0),
    ]);
    const unavailable = score.explanation.factors.filter((f) =>
      (f.note ?? "").includes("Ikke tilgjengelig"),
    );
    expect(unavailable).toHaveLength(3);
  });

  it("ignorerer bevis for feil ingrediens / feil grunnlag", () => {
    const score = run([
      nutrient("g_fiber", 5, { subjectId: "annen" }),
      nutrient("g_protein", 5, { valueBasis: "per_serving" }),
    ]);
    expect(score.value).toBe(1);
    expect(score.confidence).toBe(0);
  });
});
