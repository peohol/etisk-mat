import { describe, expect, it } from "vitest";
import type { Ingredient } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { publishedIngredientNutrition } from "./published-ingredient-detail";

function ingredient(id: string): Ingredient {
  const found = matvaretabellenImport.ingredients.find((item) => item.id === id);
  if (!found) throw new Error(`Mangler testingrediens ${id}`);
  return found;
}

describe("publishedIngredientNutrition – miljø/velferd (Fase D, problem 6)", () => {
  it("gir miljøskår med kilder for en plante-ingrediens, men ingen velferdsskår", () => {
    const result = publishedIngredientNutrition(ingredient("ing-mvt-gulrot"));
    expect(result.environmentScore).not.toBeNull();
    expect(result.environmentScore?.dimension).toBe("environment");
    expect(result.environmentSources.length).toBeGreaterThan(0);
    // Plante → velferd er ikke relevant (skal ikke vises i det hele tatt).
    expect(result.welfareScore).toBeNull();
    expect(result.welfareSources).toEqual([]);
    expect(result.welfareApplicable).toBe(false);
  });

  it("gir både miljø- og velferdsskår (med Animalia-kilde) for melk", () => {
    const result = publishedIngredientNutrition(ingredient("ing-mvt-melk"));
    expect(result.environmentScore?.dimension).toBe("environment");
    expect(result.welfareScore?.dimension).toBe("welfare");
    expect(result.welfareApplicable).toBe(true);
    expect(
      result.welfareSources.some((source) => source.id === "src-animalia-kjottets-tilstand"),
    ).toBe(true);
  });

  it("beholder helseskåren uendret", () => {
    const result = publishedIngredientNutrition(ingredient("ing-mvt-gulrot"));
    expect(result.healthScore?.dimension).toBe("health");
  });
});
