import { describe, expect, it } from "vitest";
import { IngredientDataBorrow } from "@etisk-mat/domain";
import { INGREDIENT_DATA_BORROWS } from "./ingredientDataBorrows";
import { matvaretabellenImport } from "./snapshot";

describe("INGREDIENT_DATA_BORROWS (ADR 0130)", () => {
  const corpusIds = new Set(matvaretabellenImport.ingredients.map((i) => i.id));

  it("er gyldige datalån og hver utlåner finnes i korpuset (sporbarhet)", () => {
    expect(INGREDIENT_DATA_BORROWS.length).toBeGreaterThan(0);
    for (const borrow of INGREDIENT_DATA_BORROWS) {
      expect(() => IngredientDataBorrow.parse(borrow)).not.toThrow();
      for (const lenderId of [borrow.nutritionFromId, borrow.densityFromId]) {
        if (lenderId !== undefined) expect(corpusIds.has(lenderId)).toBe(true);
      }
    }
  });

  it("dekker limesaft (← sitronsaft) og kajennepepper (← chilipulver)", () => {
    const byId = new Map(INGREDIENT_DATA_BORROWS.map((b) => [b.ingredientId, b] as const));
    expect(byId.get("ing-limesaft")?.nutritionFromId).toBe("ing-mvt-sitronsaft");
    expect(byId.get("ing-limesaft")?.densityFromId).toBe("ing-mvt-sitronsaft");
    expect(byId.get("ing-kajennepepper")?.nutritionFromId).toBe("ing-mvt-chilipulver");
    expect(byId.get("ing-kajennepepper")?.densityFromId).toBe("ing-mvt-chilipulver");
  });

  it("vaniljeekstrakt veier som vann, 1 g/ml, og låner ikke næring (regel c2f57179, #582)", () => {
    const borrow = INGREDIENT_DATA_BORROWS.find((b) => b.ingredientId === "ing-vaniljeekstrakt");
    expect(borrow?.nutritionFromId).toBeUndefined();
    const lender = matvaretabellenImport.ingredients.find((i) => i.id === borrow?.densityFromId);
    expect(lender?.densityGramPerMl).toBe(1);
  });

  // Fasit fra Matvaretabellen: «Sennep» 12.008 og «Eplecidereddik» 10.178 har begge 1 dl = 100 g.
  it.each([
    ["ing-dijonsennep", "ing-mvt-sennep"], // #718
    ["ing-sterk-chilisaus", "ing-mvt-eplecidereddik"], // #738
  ])("%s låner bare vekten, fra %s: 1 dl = 100 g", (borrowerId, lenderId) => {
    const borrow = INGREDIENT_DATA_BORROWS.find((b) => b.ingredientId === borrowerId);
    expect(borrow).toMatchObject({ densityFromId: lenderId });
    expect(borrow?.nutritionFromId).toBeUndefined();
    const lender = matvaretabellenImport.ingredients.find((i) => i.id === lenderId);
    expect(100 * (lender?.densityGramPerMl ?? Number.NaN)).toBeCloseTo(100, 5);
  });

  it("rødløk låner næring og tetthet fra løk (ADR 0130)", () => {
    const byId = new Map(INGREDIENT_DATA_BORROWS.map((b) => [b.ingredientId, b] as const));
    expect(byId.get("ing-rodlok")?.nutritionFromId).toBe("ing-mvt-lok");
    expect(byId.get("ing-rodlok")?.densityFromId).toBe("ing-mvt-lok");
  });
});
