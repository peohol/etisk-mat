import { describe, expect, it } from "vitest";
import { Recipe } from "@etisk-mat/domain";
import {
  sourcedDemoRecipe,
  sourcedNutritionPerServing,
  sourcedNutritionSource,
  sourcedRecipeScores,
} from "./factual-nutrition";

describe("faktabasert næringsdemo (Matvaretabellen)", () => {
  it("demo-oppskriften validerer mot Recipe-skjemaet og er eksempeldata", () => {
    expect(() => Recipe.parse(sourcedDemoRecipe)).not.toThrow();
    expect(sourcedDemoRecipe.isExampleData).toBe(true);
    expect(sourcedDemoRecipe.status).not.toBe("published");
  });

  it("all masse løses og kjernenæringsstoffene er fullt dekket", () => {
    expect(sourcedNutritionPerServing.unresolvedMassLines).toHaveLength(0);
    expect(sourcedNutritionPerServing.resolvedLines).toBe(
      sourcedDemoRecipe.ingredients.length,
    );
    expect(sourcedNutritionPerServing.massCoverage).toBe(1);
    expect(sourcedNutritionPerServing.complete).toBe(true);
  });

  it("dekker alle kjernenæringsstoffene fra kildedata", () => {
    // Alle fem kjernevariabler skal være til stede og fullt dekket. Mengden kan være 0 for
    // enkelte (rå råvarer har f.eks. ~0 tilsatt salt) – det er et korrekt kildebelagt tall.
    for (const unit of ["g_protein", "g_fiber", "g_salt", "g_sugar", "g_saturated_fat"] as const) {
      const entry = sourcedNutritionPerServing.nutrientsPerServing[unit];
      expect(entry, `mangler ${unit}`).toBeDefined();
      expect(entry?.gramsPerServing).toBeGreaterThanOrEqual(0);
      expect(entry?.complete).toBe(true);
    }
  });

  it("gir positivt protein- og fiberinnhold per porsjon", () => {
    expect(
      sourcedNutritionPerServing.nutrientsPerServing.g_protein?.gramsPerServing,
    ).toBeGreaterThan(0);
    expect(
      sourcedNutritionPerServing.nutrientsPerServing.g_fiber?.gramsPerServing,
    ).toBeGreaterThan(0);
  });

  it("rapporterer energi per porsjon (kcal)", () => {
    const kcal = sourcedNutritionPerServing.energyPerServing.kcal;
    expect(kcal).toBeDefined();
    expect(kcal?.amountPerServing).toBeGreaterThan(0);
  });

  it("næringstallene er knyttet til Matvaretabellen som kilde", () => {
    expect(sourcedNutritionSource?.title).toBe("Matvaretabellen");
  });

  it("rettens helseskår (health-recipe@1.1.0) beregnes fra de kildebelagte bevisene", () => {
    expect(sourcedRecipeScores.health).not.toBeNull();
    const health = sourcedRecipeScores.health!;
    expect(health.formulaVersion).toBe("health-recipe@1.1.0");
    expect(health.basis).toBe("per_100g");
    expect(health.value).toBeGreaterThan(1);
    expect(health.confidence).toBeGreaterThan(0);
    expect(health.explanation.evidenceIds.length).toBeGreaterThan(0);
  });

  it("rettens miljøskår (environment-recipe@1.1.0) beregnes fra Poore & Nemecek-bevisene", () => {
    expect(sourcedRecipeScores.environment).not.toBeNull();
    const env = sourcedRecipeScores.environment!;
    expect(env.formulaVersion).toBe("environment-recipe@1.1.0");
    expect(env.basis).toBe("per_100g");
    expect(env.value).toBeGreaterThan(1);
    expect(env.confidence).toBeGreaterThan(0);
    expect(env.explanation.evidenceIds.length).toBeGreaterThan(0);
    // Planteoppskrift → dyrevelferd er ikke aktuelt.
    expect(sourcedRecipeScores.welfare.applicable).toBe(false);
  });
});
