import { describe, expect, it } from "vitest";
import { Ingredient } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { ingredientImpactScores } from "./ingredient-impact";

const TS = "2026-06-01T00:00:00.000Z";

function corpusIngredient(id: string): Ingredient {
  const found = matvaretabellenImport.ingredients.find((item) => item.id === id);
  if (!found) throw new Error(`Mangler testingrediens ${id}`);
  return found;
}

/** Minimal ingrediens med en id som IKKE finnes i impact-datasettene. */
function syntheticIngredient(overrides: Record<string, unknown>): Ingredient {
  return Ingredient.parse({
    id: "ing-uten-impact-bevis",
    canonicalName: "Testvare",
    slug: "testvare",
    category: "annet",
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  });
}

describe("ingredientImpactScores (Fase 5)", () => {
  it("gir miljøskår med kilder for en plante-ingrediens, men ingen velferd (ikke relevant)", () => {
    const result = ingredientImpactScores(corpusIngredient("ing-mvt-gulrot"));
    expect(result.environmentScore?.dimension).toBe("environment");
    expect(result.environmentSources.length).toBeGreaterThan(0);
    expect(result.welfareScore).toBeNull();
    expect(result.welfareSources).toEqual([]);
    expect(result.welfareApplicable).toBe(false);
  });

  it("gir både miljø- og velferdsskår (med Animalia-kilde) for melk", () => {
    const result = ingredientImpactScores(corpusIngredient("ing-mvt-melk"));
    expect(result.environmentScore?.dimension).toBe("environment");
    expect(result.welfareScore?.dimension).toBe("welfare");
    expect(result.welfareApplicable).toBe(true);
    expect(result.welfareSources.some((source) => source.id === "src-animalia-kjottets-tilstand")).toBe(
      true,
    );
  });

  it("gir velferd for egg via pipeline-id (ing-mvt-egg) – uavhengig av korpus-medlemskap", () => {
    // ing-mvt-egg trenger ikke ligge i det publiserte korpuset; velferdsbeviset er bundet på id-en.
    const egg = syntheticIngredient({ id: "ing-mvt-egg", category: "egg", slug: "egg" });
    const result = ingredientImpactScores(egg);
    expect(result.welfareApplicable).toBe(true);
    expect(result.welfareScore?.dimension).toBe("welfare");
    expect(result.welfareSources.length).toBeGreaterThan(0);
  });

  it("animalsk ingrediens UTEN bevis: relevant, men ingen skår (skiller «ikke vurdert» fra «ikke relevant»)", () => {
    const result = ingredientImpactScores(syntheticIngredient({ category: "kjøtt" }));
    expect(result.welfareApplicable).toBe(true);
    expect(result.welfareScore).toBeNull();
    expect(result.environmentScore).toBeNull();
  });

  it("plante-ingrediens uten impact-bevis: alt null/tomt, velferd ikke relevant", () => {
    const result = ingredientImpactScores(syntheticIngredient({ category: "grønnsak" }));
    expect(result.environmentScore).toBeNull();
    expect(result.environmentSources).toEqual([]);
    expect(result.welfareScore).toBeNull();
    expect(result.welfareApplicable).toBe(false);
  });
});
