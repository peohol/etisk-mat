import { describe, expect, it } from "vitest";
import type { EvidenceItem, Ingredient } from "@etisk-mat/domain";
import { Recipe } from "@etisk-mat/domain";
import { sourcedDemoRecipe } from "@etisk-mat/example-data";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { estimateRecipeNutrientsPerServing, recipeScoresV2 } from "@etisk-mat/scoring";
import {
  agribalyseEcotoxEvidence,
  deduceBiodiversityEvidence,
  pooreNemecekEnvironmentEvidence,
} from "./sourced-impact";

// Ingredienser og bevis (Matvaretabellen + P&N + AGRIBALYSE + DeDuCE) for demo-oppskriften.
const ingredientsById: ReadonlyMap<string, Ingredient> = new Map(
  matvaretabellenImport.ingredients.map((ing) => [ing.id, ing]),
);
const evidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]> = (() => {
  const byId = new Map<string, EvidenceItem[]>();
  for (const ev of [
    ...matvaretabellenImport.evidence,
    ...pooreNemecekEnvironmentEvidence,
    ...agribalyseEcotoxEvidence,
    ...deduceBiodiversityEvidence,
  ]) {
    if (ev.subjectType !== "ingredient" || ev.subjectId === undefined) continue;
    const list = byId.get(ev.subjectId) ?? [];
    list.push(ev);
    byId.set(ev.subjectId, list);
  }
  return byId;
})();

const nutritionPerServing = estimateRecipeNutrientsPerServing({
  recipe: sourcedDemoRecipe,
  ingredientsById,
  evidenceByIngredientId,
});

const recipeScores = recipeScoresV2(
  { recipe: sourcedDemoRecipe, ingredientsById, evidenceByIngredientId },
  { computedAt: sourcedDemoRecipe.updatedAt },
);

describe("faktabasert næringsdemo (Matvaretabellen)", () => {
  it("demo-oppskriften validerer mot Recipe-skjemaet og er eksempeldata", () => {
    expect(() => Recipe.parse(sourcedDemoRecipe)).not.toThrow();
    expect(sourcedDemoRecipe.isExampleData).toBe(true);
    expect(sourcedDemoRecipe.status).not.toBe("published");
  });

  it("all masse løses og kjernenæringsstoffene er fullt dekket", () => {
    expect(nutritionPerServing.unresolvedMassLines).toHaveLength(0);
    expect(nutritionPerServing.resolvedLines).toBe(sourcedDemoRecipe.ingredients.length);
    expect(nutritionPerServing.massCoverage).toBe(1);
    expect(nutritionPerServing.complete).toBe(true);
  });

  it("dekker alle kjernenæringsstoffene fra kildedata", () => {
    for (const unit of ["g_protein", "g_fiber", "g_salt", "g_sugar", "g_saturated_fat"] as const) {
      const entry = nutritionPerServing.nutrientsPerServing[unit];
      expect(entry, `mangler ${unit}`).toBeDefined();
      expect(entry?.gramsPerServing).toBeGreaterThanOrEqual(0);
      expect(entry?.complete).toBe(true);
    }
  });

  it("gir positivt protein- og fiberinnhold per porsjon", () => {
    expect(nutritionPerServing.nutrientsPerServing.g_protein?.gramsPerServing).toBeGreaterThan(0);
    expect(nutritionPerServing.nutrientsPerServing.g_fiber?.gramsPerServing).toBeGreaterThan(0);
  });

  it("rapporterer energi per porsjon (kcal)", () => {
    const kcal = nutritionPerServing.energyPerServing.kcal;
    expect(kcal).toBeDefined();
    expect(kcal?.amountPerServing).toBeGreaterThan(0);
  });

  it("næringstallene er knyttet til Matvaretabellen som kilde", () => {
    expect(matvaretabellenImport.evidence[0]?.source?.title).toBe("Matvaretabellen");
  });

  it("rettens helseskår (health-recipe@1.2.1) beregnes fra de kildebelagte bevisene", () => {
    expect(recipeScores.health).not.toBeNull();
    const health = recipeScores.health!;
    expect(health.formulaVersion).toBe("health-recipe@1.3.0");
    expect(health.basis).toBe("per_100g");
    expect(health.value).toBeGreaterThan(1);
    expect(health.confidence).toBeGreaterThan(0);
    expect(health.explanation.evidenceIds.length).toBeGreaterThan(0);
  });

  it("rettens miljøskår (environment-recipe@1.1.0) beregnes fra Poore & Nemecek-bevisene", () => {
    expect(recipeScores.environment).not.toBeNull();
    const env = recipeScores.environment!;
    expect(env.formulaVersion).toBe("environment-recipe@1.1.0");
    expect(env.basis).toBe("per_100g");
    expect(env.value).toBeGreaterThan(1);
    expect(env.confidence).toBeGreaterThan(0);
    expect(env.explanation.evidenceIds.length).toBeGreaterThan(0);
    // Planteoppskrift → dyrevelferd er nå en faktisk vurdert 100 (ADR 0175), ikke «ikke aktuelt».
    expect(recipeScores.welfare.applicable).toBe(true);
    expect(recipeScores.welfare.assessed).toBe(true);
    if (recipeScores.welfare.assessed) {
      expect(recipeScores.welfare.score.value).toBe(100);
      expect(recipeScores.welfare.score.formulaVersion).toBe("welfare-recipe@2.0.0");
    }
  });
});
