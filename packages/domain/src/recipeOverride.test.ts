import { describe, expect, it } from "vitest";
import { RecipeOverride } from "./recipeOverride";

/** En gyldig RecipeIngredient (g har deterministisk omregning → kanonisk mengde/enhet kreves). */
const line = (ingredientId: string, grams: number) => ({
  ingredientId,
  displayQuantity: grams,
  displayUnit: "g" as const,
  canonicalQuantity: grams,
  canonicalUnit: "g" as const,
});

describe("RecipeOverride-skjema", () => {
  it("godtar et overlegg med gyldige ingredienslinjer", () => {
    const parsed = RecipeOverride.parse({
      recipeId: "recipe-eggerore",
      ingredients: [line("ing-egg", 150)],
      updatedBy: "admin@etiskmat.no",
    });
    expect(parsed.ingredients).toHaveLength(1);
    expect(parsed.updatedBy).toBe("admin@etiskmat.no");
  });

  it("updatedBy er valgfri", () => {
    const parsed = RecipeOverride.parse({
      recipeId: "recipe-eggerore",
      ingredients: [line("ing-egg", 150)],
    });
    expect(parsed.updatedBy).toBeUndefined();
  });

  it("krever minst én ingrediens", () => {
    expect(() => RecipeOverride.parse({ recipeId: "recipe-x", ingredients: [] })).toThrow();
  });

  it("avviser en ugyldig ingredienslinje (RecipeIngredient-invariant arves)", () => {
    expect(() =>
      RecipeOverride.parse({
        recipeId: "recipe-x",
        // g uten kanonisk mengde/enhet bryter omregningskravet.
        ingredients: [{ ingredientId: "ing-egg", displayQuantity: 100, displayUnit: "g" }],
      }),
    ).toThrow();
  });
});
