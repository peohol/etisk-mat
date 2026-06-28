import { describe, expect, it } from "vitest";
import {
  assessMassProvenanceCoverage,
  assessRecipePublishability,
  resolveRecipeMassLines,
} from "@etisk-mat/scoring";
// Eksempeldataene (eksempel-ingredienser + -oppskrifter) bor i @etisk-mat/example-data; app-katalogen
// `@/data/ingredients` peker nå på de publiserte oppskriftenes ingredienser (published-ingredients.ts).
import {
  exampleIngredients as ingredients,
  exampleDensityAttributeProvenance,
  exampleDensityEvidence,
} from "@etisk-mat/example-data";
import { findSourceRecord } from "@etisk-mat/sources";
import { recipes } from "./recipes";

// Integrasjonstest: kjører masselaget og provenance-gaten på den FAKTISKE eksempeldataen
// (ingen oppdiktede nærings-/miljøtall). Verifiserer at masse kan beregnes, og at eksempeldata
// korrekt IKKE er publiserbar via masse-provenance (tetthet uten kilde).

const ingredientsById = new Map(
  ingredients.map((ingredient) => [ingredient.id, ingredient] as const),
);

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
    // 200 g egg + 60 g gulrot + 2 ts (=10 ml) rapsolje × 0.90 g/ml = 9.0 g → 269.0 g
    expect(masses.totalResolvedMassGrams).toBeCloseTo(269.0, 6);
  });

  it("alle linjer i linsegryta får masse", () => {
    const masses = resolveRecipeMassLines(recipeById("recipe-rod-linsegryte"), ingredientsById);
    expect(masses.unresolvedMassLines).toHaveLength(0);
    // 200 g linser + 150 g gulrot + 1 ss (=15 ml) rapsolje × 0.90 = 13.5 g → 363.5 g
    expect(masses.totalResolvedMassGrams).toBeCloseTo(363.5, 6);
  });
});

describe("eksempeldata gjennom provenance-gaten", () => {
  it("uten provenance er rapsolje-linja (ml) ikke dekket", () => {
    // Tom AttributeProvenance → tetthetsbaserte (ml) linjer mangler kildebelegg.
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

  it("med Matvaretabellen-belagt tetthet blir rapsolje-linjas masse publiserbar", () => {
    // Den kildebelagte tettheten (Matvaretabellen, primær tetthetskilde) dekker rapsolje-linja, og
    // den density-godkjente kilden gjør masse-provenancen publiserbar.
    const density = findSourceRecord("src-matvaretabellen");
    expect(density?.allowedForDimensions).toContain("density");
    const result = assessRecipePublishability({
      recipe: recipeById("recipe-eggerore-gulrot"),
      ingredientsById,
      attributeProvenance: exampleDensityAttributeProvenance,
      evidence: [],
      evidenceById: new Map(exampleDensityEvidence.map((e) => [e.id, e] as const)),
      sourceMetadataById: new Map(),
      sourceRecordsById: new Map(density ? [[density.id, density]] : []),
      requiredDimension: "nutrition",
    });
    expect(result.massProvenance.publishable).toBe(true);
  });
});
