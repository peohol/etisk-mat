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

  it("rødløk låner næring og tetthet fra løk (ADR 0130)", () => {
    const byId = new Map(INGREDIENT_DATA_BORROWS.map((b) => [b.ingredientId, b] as const));
    expect(byId.get("ing-rodlok")?.nutritionFromId).toBe("ing-mvt-lok");
    expect(byId.get("ing-rodlok")?.densityFromId).toBe("ing-mvt-lok");
  });
});
