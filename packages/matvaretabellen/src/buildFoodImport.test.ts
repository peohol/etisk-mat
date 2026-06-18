import { describe, expect, it } from "vitest";
import { buildFoodCompletionEvidence } from "./buildFoodImport";
import { MAPPED_VALUE_UNITS } from "./nutrientMapping";
import type { ApiFood } from "./api";

const TS = "2026-06-18T00:00:00.000Z";

const FOOD: ApiFood = {
  foodId: "99.1",
  foodGroupId: "06",
  foodName: "Testvare, rå",
  energy: { sourceId: "U.1", quantity: 200, unit: "kJ" },
  calories: { sourceId: "U.1", quantity: 48, unit: "kcal" },
  constituents: [
    { nutrientId: "Protein", sourceId: "U.1", quantity: 1, unit: "g" },
    { nutrientId: "Fett", sourceId: "U.1", quantity: 0.2, unit: "g" },
    { nutrientId: "Karbo", sourceId: "U.1", quantity: 10, unit: "g" },
    { nutrientId: "Fiber", sourceId: "U.1", quantity: 2, unit: "g" },
    { nutrientId: "Mono+Di", sourceId: "U.1", quantity: 8, unit: "g" },
    { nutrientId: "Mettet", sourceId: "U.1", quantity: 0.1, unit: "g" },
    { nutrientId: "NaCl", sourceId: "U.1", quantity: 0.01, unit: "g" },
  ],
  portions: [{ portionName: "1 dl", portionUnit: "dl", quantity: 100, unit: "g" }],
};

describe("buildFoodCompletionEvidence (ADR 0099)", () => {
  it("bygger kilde-rent næringsbevis knyttet til en vilkårlig ingrediens-id", () => {
    const built = buildFoodCompletionEvidence(FOOD, "ing-limesaft", TS);
    // Ett bevis per mappet næringsenhet.
    expect(built.evidence).toHaveLength(MAPPED_VALUE_UNITS.length);
    expect(built.evidence.every((e) => e.subjectId === "ing-limesaft")).toBe(true);
    // Kilde-renhet: KUN Matvaretabellen.
    expect(built.evidence.every((e) => e.source.sourceRecordId === "src-matvaretabellen")).toBe(true);
    expect(built.evidence.every((e) => e.dimension === "health")).toBe(true);
    // 1 dl = 100 g ⇒ tetthet 1 g/ml.
    expect(built.densityGramPerMl).toBe(1);
    // Attributt-provenance 1:1 med bevisene.
    expect(built.attributeProvenance).toHaveLength(MAPPED_VALUE_UNITS.length);
  });

  it("kaster ved enhetsavvik (defensiv mapping)", () => {
    const bad: ApiFood = {
      ...FOOD,
      constituents: FOOD.constituents.map((c) =>
        c.nutrientId === "Protein" ? { ...c, unit: "mg" } : c,
      ),
    };
    expect(() => buildFoodCompletionEvidence(bad, "ing-x", TS)).toThrow();
  });
});
