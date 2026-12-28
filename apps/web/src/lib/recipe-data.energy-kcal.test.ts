import { describe, expect, it } from "vitest";
import type { RecipeNutrientsPerServing } from "@etisk-mat/scoring";
import { buildNutritionRows } from "./recipe-data";

/**
 * Regresjonsvakt for Codex P2 (#357): den VISTE energien (kcal-raden) må følge SAMME oppjustering som
 * skaleringsgrunnlaget (energyBaseForScaling) ved delvis dekning – ellers spriker et kcal-mål og det
 * viste kcal-tallet, og avviket blir feilaktig tilskrevet avrunding. `energyKcalFactor` skalerer KUN
 * energiraden; makro-/mikrorader er uendret.
 */
function nutrients(): RecipeNutrientsPerServing {
  return {
    servings: 2,
    totalResolvedMassGrams: 1000,
    estimatedServingMassGrams: 500,
    massCoverage: 1,
    resolvedLines: 2,
    totalLines: 2,
    unresolvedMassLines: [],
    coverageBasis: {
      unresolvedMassLines: [],
      totalLines: 2,
      resolvedLines: 2,
      totalResolvedMassGrams: 1000,
    },
    massComplete: true,
    nutrientsPerServing: {
      g_protein: { gramsPerServing: 20, contributingLines: 2, complete: true },
    },
    energyPerServing: {
      kcal: {
        amountPerServing: 380,
        contributingLines: 1,
        complete: false,
        notApplicableLines: 0,
        coveredMassGrams: 950,
      },
    },
    micronutrientsPerServing: {},
    complete: false,
    caveats: [],
  };
}

describe("buildNutritionRows energyKcalFactor", () => {
  it("faktor 1 lar kcal-raden være uendret (no-op)", () => {
    const rows = buildNutritionRows(nutrients(), 1)?.rows ?? [];
    const kcal = rows.find((r) => r.sourceUnit === "kcal");
    expect(kcal?.amountPerServing).toBeCloseTo(380, 6);
    // per100g: 380 × (2 × 100 / 1000) = 76.
    expect(kcal?.amountPer100g).toBeCloseTo(76, 6);
  });

  it("oppjusterer KUN energiraden (per porsjon + per 100 g), ikke makroene", () => {
    const factor = 1 / 0.95; // 95 % energidekning ⇒ 380 → 400.
    const rows = buildNutritionRows(nutrients(), factor)?.rows ?? [];
    const kcal = rows.find((r) => r.sourceUnit === "kcal");
    const protein = rows.find((r) => r.sourceUnit === "g_protein");
    expect(kcal?.amountPerServing).toBeCloseTo(400, 6);
    expect(kcal?.amountPer100g).toBeCloseTo(80, 6); // 76 × (1/0.95)
    // Makroen er urørt av energifaktoren.
    expect(protein?.amountPerServing).toBeCloseTo(20, 6);
    expect(protein?.amountPer100g).toBeCloseTo(4, 6); // 20 × (2 × 100 / 1000)
  });
});
