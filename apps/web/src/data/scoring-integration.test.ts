import { describe, expect, it } from "vitest";
import { assessMassProvenanceCoverage, resolveRecipeMassLines } from "@etisk-mat/scoring";
// Eksempeldataene (eksempel-ingredienser + -oppskrifter) bor i @etisk-mat/example-data; app-katalogen
// `@/data/ingredients` peker nå på de publiserte oppskriftenes ingredienser (published-ingredients.ts).
import { exampleIngredients as ingredients } from "@etisk-mat/example-data";
import { recipes } from "./recipes";

// Integrasjonstest: kjører masselaget og provenance-gaten på den FAKTISKE eksempeldataen
// (ingen oppdiktede nærings-/miljøtall). Verifiserer at masse kan beregnes, og at eksempeldata
// korrekt IKKE er publiserbar via masse-provenance (tetthet uten kilde).

const ingredientsById = new Map(ingredients.map((ingredient) => [ingredient.id, ingredient] as const));

function recipeById(id: string) {
  const recipe = recipes.find((r) => r.id === id);
  if (recipe === undefined) throw new Error(`Mangler eksempeloppskrift ${id}`);
  return recipe;
}

describe("eksempeldata gjennom masselaget", () => {
  it("alle linjer i eggerøre-oppskriften får masse (g direkte + ts→ml via tetthet)", () => {
    const masses = resolveRecipeMassLines(recipeById("recipe-eggerore-gulrot"), ingredientsById);
    expect(masses.unresolvedMassLines).toHaveLength(0);
    expect(masses.resolvedLines).toBe(3);
    // 200 g egg + 60 g gulrot + 2 ts (=10 ml) rapsolje × 0.92 g/ml = 9.2 g → 269.2 g
    expect(masses.totalResolvedMassGrams).toBeCloseTo(269.2, 6);
  });

  it("alle linjer i linsegryta får masse", () => {
    const masses = resolveRecipeMassLines(recipeById("recipe-rod-linsegryte"), ingredientsById);
    expect(masses.unresolvedMassLines).toHaveLength(0);
    // 200 g linser + 150 g gulrot + 1 ss (=15 ml) rapsolje × 0.92 = 13.8 g → 363.8 g
    expect(masses.totalResolvedMassGrams).toBeCloseTo(363.8, 6);
  });
});

describe("eksempeldata gjennom provenance-gaten", () => {
  it("eksempeloppskrift er IKKE publiserbar via masse-provenance (tetthet uten kilde)", () => {
    // Ingen AttributeProvenance i eksempeldata → tetthetsbaserte (ml) linjer mangler kildebelegg.
    const coverage = assessMassProvenanceCoverage({
      recipe: recipeById("recipe-eggerore-gulrot"),
      ingredientsById,
      attributeProvenance: [],
    });
    expect(coverage.totalLines).toBe(3);
    // Bare rapsolje-linja (ml) krever et masse-faktatall; g-linjene (egg, gulrot) krever ingen.
    expect(coverage.linesRequiringProvenance).toBe(1);
    expect(coverage.publishable).toBe(false);
    expect(coverage.uncovered).toHaveLength(1);
    expect(coverage.uncovered[0]?.ingredientId).toBe("ing-rapsolje");
  });
});
