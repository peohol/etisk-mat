import { describe, expect, it } from "vitest";
import { recipeViewBySlug } from "./recipe-data.fixtures";

/**
 * Telte delenheter (ADR 0099): web-visningen skal bære den KILDEBELAGTE vekten per del, slik at
 * enhetsvekslingen («~X g») matcher massen skåringen bruker – og IKKE standardvekten for den hele varen,
 * og heller ikke et tall modellen har anslått på linjen (#674). Lasagnens «2 fedd hvitløk» dekker
 * tilfellet. (Selve veksle-/hint-logikken testes i `recipe-line-units.test.ts`.)
 */
describe("web-visning: telt delenhet bærer kildebelagt vekt per del (ADR 0099)", () => {
  it("lasagnens hvitløkslinje viser 2 fedd à 3 g, atskilt fra hel-vare-vekten", () => {
    const garlic = recipeViewBySlug("lasagne")?.ingredients.find(
      (line) => line.ingredientId === "ing-mvt-hvitlok",
    );
    expect(garlic).toMatchObject({
      displayQuantity: 2,
      countedUnit: "fedd",
      gramPerCountedUnit: { fedd: 3 },
    });
    expect(garlic?.canonicalGrams).toBeUndefined();
    if (garlic?.gramPerPiece !== undefined) expect(garlic.gramPerPiece).toBeGreaterThan(3);
  });
});
