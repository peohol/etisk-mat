import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient, Score } from "@etisk-mat/domain";
import { isScorableWelfareEvidence, welfareScoreV1 } from "./index";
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
    category: "kjøtt",
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  });
}

let evSeq = 0;
function wq(unit: string, value: number, overrides: Record<string, unknown> = {}): EvidenceItem {
  evSeq += 1;
  return EvidenceItem.parse({
    id: `ev-${unit}-${evSeq}`,
    subjectType: "ingredient",
    subjectId: ING_ID,
    claim: `${unit}-vurdering`,
    dimension: "welfare",
    value,
    valueUnit: unit,
    valueBasis: "absolute",
    source: SOURCE,
    confidence: 0.8,
    retrievedAt: TS,
    ...overrides,
  });
}

function run(evidence: EvidenceItem[], ingredientOverrides: Record<string, unknown> = {}) {
  const input: IngredientScoringInput = {
    ingredient: makeIngredient(ingredientOverrides),
    evidence,
  };
  return welfareScoreV1(input, { computedAt: TS });
}

const ALL_FIVE = [
  wq("wq_feeding", 60),
  wq("wq_environment", 60),
  wq("wq_health", 60),
  wq("wq_behaviour", 60),
  wq("wq_slaughter", 60),
];

describe("welfareScoreV1 (welfare@1.0.0)", () => {
  it("planteingrediens → not_applicable med begrunnelse", () => {
    const result = run([], { category: "grønnsak" });
    expect(result.applicable).toBe(false);
    if (!result.applicable) expect(result.reason).toContain("miljøskåren");
  });

  it("animalsk ingrediens → gyldig Score med riktig versjon/dimensjon", () => {
    const result = run(ALL_FIVE);
    expect(result.applicable).toBe(true);
    if (!result.applicable) return;
    expect(() => Score.parse(result.score)).not.toThrow();
    expect(result.score.dimension).toBe("welfare");
    expect(result.score.formulaVersion).toBe("welfare@1.0.0");
    expect(result.score.value).toBeCloseTo(60, 5);
    // Full dekning: 1.0 × 0.8 × samsvar 1.
    expect(result.score.confidence).toBeCloseTo(0.8, 5);
    expect(result.score.explanation.factors).toHaveLength(5);
  });

  it("vekter delskårene 15/20/30/20/15", () => {
    // helse(WQ) 30 % på 100, resten på 50 → 0.3·100 + 0.7·50 = 65.
    const result = run([
      wq("wq_feeding", 50),
      wq("wq_environment", 50),
      wq("wq_health", 100),
      wq("wq_behaviour", 50),
      wq("wq_slaughter", 50),
    ]);
    if (!result.applicable) throw new Error("forventet applicable");
    expect(result.score.value).toBeCloseTo(65, 5);
  });

  it("kjøtt med delvis data: re-normaliserer over bevislagte delskårer", () => {
    // Kun wq_health 80 → verdien er 80; dekning 30/100 → confidence 0.3 × 0.8.
    const result = run([wq("wq_health", 80)]);
    if (!result.applicable) throw new Error("forventet applicable");
    expect(result.score.value).toBeCloseTo(80, 5);
    expect(result.score.confidence).toBeCloseTo(0.3 * 0.8, 5);
  });

  it("fisk med delvis data: streng lav antakelse (20) for manglende delskårer", () => {
    // Fisk, kun wq_health 80: 0.3·80 + 0.7·20 = 38. Confidence teller bare bevis: 0.3 × 0.8.
    const result = run([wq("wq_health", 80)], { category: "fisk_skalldyr" });
    if (!result.applicable) throw new Error("forventet applicable");
    expect(result.score.value).toBeCloseTo(38, 5);
    expect(result.score.confidence).toBeCloseTo(0.3 * 0.8, 5);
    expect(result.score.explanation.caveats.some((c) => c.includes("Streng modell"))).toBe(true);
  });

  it("fisk uten data: lav verdi (20), ikke nøytral, og confidence 0", () => {
    const result = run([], { category: "fisk_skalldyr" });
    if (!result.applicable) throw new Error("forventet applicable");
    expect(result.score.value).toBeCloseTo(20, 5);
    expect(result.score.confidence).toBe(0);
  });

  it("kjøtt uten data: nedre grense (1) og confidence 0", () => {
    const result = run([]);
    if (!result.applicable) throw new Error("forventet applicable");
    expect(result.score.value).toBe(1);
    expect(result.score.confidence).toBe(0);
  });

  it("flere observasjoner: konservativ (lavest) publiseres og sprik senker confidence", () => {
    const result = run([wq("wq_health", 30), wq("wq_health", 90)]);
    if (!result.applicable) throw new Error("forventet applicable");
    expect(result.score.value).toBeCloseTo(30, 5);
    // dekning 0.3 × bevis 0.8 × samsvar 30/90.
    expect(result.score.confidence).toBeCloseTo(0.3 * 0.8 * (30 / 90), 5);
  });

  it("delskår under kritisk terskel gir kritisk velferdsflagg", () => {
    const result = run([wq("wq_slaughter", 10)]);
    if (!result.applicable) throw new Error("forventet applicable");
    expect(result.criticalFlags).toHaveLength(1);
    expect(result.criticalFlags[0]).toContain("Håndtering og slakt");
  });

  it("ignorerer bevis med feil dimensjon/basis/subjekt", () => {
    const result = run([
      wq("wq_health", 80, { dimension: "health" }),
      wq("wq_health", 80, { valueBasis: "per_100g" }),
      wq("wq_health", 80, { subjectId: "annen" }),
    ]);
    if (!result.applicable) throw new Error("forventet applicable");
    expect(result.score.value).toBe(1);
    expect(result.score.confidence).toBe(0);
  });
});

describe("isScorableWelfareEvidence", () => {
  it("godtar et skårbart wq_*-bevis for ingrediensen", () => {
    expect(isScorableWelfareEvidence(wq("wq_health", 80), ING_ID)).toBe(true);
  });

  it("avviser bevis med feil dimensjon, basis, enhet, subjekt eller uten verdi", () => {
    expect(isScorableWelfareEvidence(wq("wq_health", 80, { dimension: "health" }), ING_ID)).toBe(
      false,
    );
    expect(isScorableWelfareEvidence(wq("wq_health", 80, { valueBasis: "per_100g" }), ING_ID)).toBe(
      false,
    );
    expect(isScorableWelfareEvidence(wq("wq_health", 80, { subjectId: "annen" }), ING_ID)).toBe(
      false,
    );
    // Ikke-skårbar enhet (beskrivende/feil enhet) – telles ikke som velferdsdekning.
    expect(isScorableWelfareEvidence(wq("kg_co2e", 80, { valueUnit: "kg_co2e" }), ING_ID)).toBe(
      false,
    );
  });
});
