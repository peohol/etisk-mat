import { describe, expect, it } from "vitest";
import { recipeViewBySlug } from "./recipe-data.fixtures";

/**
 * Regresjonsvakt for at oppskriftens «Næring per porsjon» også viser MIKRONÆRING (mg/µg, ADR 0100).
 * De 47 Matvaretabellen-ingrediensene er beriket med mikronæring, så en publisert oppskrift skal få
 * minst én mikronæringsrad i tillegg til makroene. Mikronæring påvirker ikke `nutritionComplete`.
 */
describe("web-næringsvisning: mikronæring per porsjon", () => {
  it("lasagnen viser mikronæringsrader (mg/µg) i tillegg til makroene", () => {
    const view = recipeViewBySlug("lasagne");
    expect(view).toBeDefined();
    const rows = view!.nutritionRows;
    expect(rows).not.toBeNull();
    const microRows = rows!.filter((r) => r.unit === "mg" || r.unit === "µg");
    // Minst ett mikronæringsstoff skal være dekket og vist.
    expect(microRows.length).toBeGreaterThan(0);
    // Mikronæring kobles til de samme per-linje-bidragene som makroene (for porsjonsskalering).
    for (const row of microRows) {
      const summed = view!.ingredientContributions.reduce(
        (acc, c) => acc + (c.nutrients[row.sourceUnit] ?? 0),
        0,
      );
      expect(summed).toBeGreaterThan(0);
    }
  });

  it("merker delsum-mikronæring (bare noen ingredienser har stoffet) på raden", () => {
    // Guacamole har en animalsk-spesifikk mangel: Vitamin B12 dekkes bare av noen linjer → delsum.
    const view = recipeViewBySlug("guacamole");
    expect(view).toBeDefined();
    const microRows = (view!.nutritionRows ?? []).filter((r) => r.unit === "mg" || r.unit === "µg");
    const partial = microRows.filter((r) => r.partial);
    // Minst én delsum-rad skal være merket (ellers ville undertallet vises uten forbehold).
    expect(partial.length).toBeGreaterThan(0);
    // Fullt dekkede mikronæringsstoff skal IKKE merkes som delsum.
    expect(microRows.some((r) => r.partial === false)).toBe(true);
  });
});
