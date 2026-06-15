import { describe, expect, it } from "vitest";
import { kassalappPriceSelection } from "@etisk-mat/public-data";
import { ingredientPriceView } from "./ingredient-price";

describe("ingredientPriceView", () => {
  it("returnerer pris for en ingrediens som finnes i snapshotet", () => {
    const first = kassalappPriceSelection[0]!;
    const view = ingredientPriceView(first.ingredientId);
    expect(view).not.toBeNull();
    expect(view?.nokPerKg).toBe(first.nokPerKg);
    expect(view?.retrievedAt).toBe(first.retrievedAt);
  });

  it("har konsistent bånd (low ≤ hovedtall ≤ high) der bånd finnes", () => {
    for (const row of kassalappPriceSelection) {
      const view = ingredientPriceView(row.ingredientId)!;
      if (view.nokPerKgLow != null && view.nokPerKgHigh != null) {
        expect(view.nokPerKgLow).toBeLessThanOrEqual(view.nokPerKg);
        expect(view.nokPerKgHigh).toBeGreaterThanOrEqual(view.nokPerKg);
      }
    }
  });

  it("returnerer null for en ukjent ingrediens", () => {
    expect(ingredientPriceView("ing-finnes-ikke")).toBeNull();
  });
});
