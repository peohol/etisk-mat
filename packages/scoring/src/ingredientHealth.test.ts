import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient } from "@etisk-mat/domain";
import { ingredientHealthScore, hasExtendedHealthData } from "./index";
import type { IngredientScoringInput } from "./index";

const ING_ID = "ing-1";
const TS = "2026-06-21T00:00:00.000Z";
const SOURCE = {
  id: "src-1",
  sourceType: "manual_entry",
  title: "Testkilde (fixture)",
  retrievedAt: TS,
  retrievalMethod: "manual",
  reliabilityTier: "unknown",
};

function ingredient(): Ingredient {
  return Ingredient.parse({
    id: ING_ID,
    canonicalName: "Testingrediens",
    slug: "testingrediens",
    category: "annet",
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  });
}

function nutrient(unit: string, value: number): EvidenceItem {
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
  });
}

function run(evidence: EvidenceItem[]) {
  const input: IngredientScoringInput = { ingredient: ingredient(), evidence };
  return {
    score: ingredientHealthScore(input, { computedAt: TS }),
    extended: hasExtendedHealthData(input),
  };
}

/** De grunnleggende health@1.1.0-makroene (ingen utvidet data). */
const BASIC = [
  nutrient("g_fiber", 5),
  nutrient("g_protein", 5),
  nutrient("g_salt", 0.5),
  nutrient("g_sugar", 3),
  nutrient("g_saturated_fat", 1),
];

describe("ingredientHealthScore (datadrevet valg av health-formel, ADR 0100)", () => {
  it("bruker health@1.1.0 som fallback når bare grunnleggende makroer finnes", () => {
    const { score, extended } = run(BASIC);
    expect(extended).toBe(false);
    expect(score.formulaVersion).toBe("health@1.1.0");
  });

  it("bruker health@1.3.0 når energidata (kcal) finnes", () => {
    const { score, extended } = run([...BASIC, nutrient("kcal", 150)]);
    expect(extended).toBe(true);
    expect(score.formulaVersion).toBe("health@1.3.0");
  });

  it("bruker health@1.3.0 når mikronæring finnes", () => {
    const { score, extended } = run([...BASIC, nutrient("mg_iron", 4)]);
    expect(extended).toBe(true);
    expect(score.formulaVersion).toBe("health@1.3.0");
  });

  it("bruker health@1.3.0 når tilsatt sukker finnes", () => {
    const { score } = run([...BASIC, nutrient("g_added_sugar", 2)]);
    expect(score.formulaVersion).toBe("health@1.3.0");
  });

  it("g_total_sugar alene (uten øvrig utvidet data) trigger IKKE 1.2.1 (regnes som basis-sukker)", () => {
    const { extended } = run([
      nutrient("g_fiber", 5),
      nutrient("g_protein", 5),
      nutrient("g_salt", 0.5),
      nutrient("g_total_sugar", 3),
      nutrient("g_saturated_fat", 1),
    ]);
    expect(extended).toBe(false);
  });
});
