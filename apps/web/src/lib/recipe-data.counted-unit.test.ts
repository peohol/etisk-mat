import { describe, expect, it } from "vitest";
import { recipeViewBySlug } from "./recipe-data.fixtures";

/**
 * Telte delenheter (ADR 0099): web-visningen skal bære linjens EGEN kanoniske masse (`canonicalGrams`)
 * for en `stk`-linje med eksplisitt gram, slik at enhetsvekslingen («~X g») matcher massen skåringen
 * bruker – og IKKE standardvekten for den hele varen. Lasagnens «2 fedd hvitløk» (6 g, mens en hel løk
 * er ~45 g) dekker tilfellet. (Selve veksle-/hint-logikken testes i `recipe-line-units.test.ts`.)
 */
describe("web-visning: telt delenhet bærer egen kanonisk masse (ADR 0099)", () => {
  it("lasagnens hvitløkslinje viser countedUnit «fedd» og canonicalGrams 6, atskilt fra hel-vare-vekten", () => {
    const view = recipeViewBySlug("lasagne");
    expect(view).toBeDefined();
    const garlic = view!.ingredients.find((l) => l.ingredientId === "ing-mvt-hvitlok");
    expect(garlic).toBeDefined();
    expect(garlic!.countedUnit).toBe("fedd");
    expect(garlic!.canonicalGrams).toBe(6);
    // Standardvekt per hel vare finnes på ingrediensen, men er mye større enn delenhetens masse –
    // det er nettopp derfor gram-visningen skal bruke canonicalGrams, ikke gramPerPiece, for et fedd.
    if (garlic!.gramPerPiece !== undefined) {
      expect(garlic!.gramPerPiece).toBeGreaterThan(garlic!.canonicalGrams!);
    }
  });
});
