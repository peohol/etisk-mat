import { describe, expect, it } from "vitest";
import type { SubstitutionRule } from "@etisk-mat/domain";
import { addIngredientSwap, ingredientSwaps, removeIngredientSwap } from "./substitution-rules";

const categoryRule: SubstitutionRule = {
  fromCategory: "kjøtt",
  toIngredientIds: ["ing-tofu", "ing-bonner"],
};

describe("ingredientSwaps", () => {
  it("trekker ut kun ingrediens-regler, med første mål", () => {
    const rules: SubstitutionRule[] = [
      categoryRule,
      { fromIngredientId: "ing-melk", toIngredientIds: ["ing-havremelk", "ing-soyamelk"] },
    ];
    expect(ingredientSwaps(rules)).toEqual([
      { fromIngredientId: "ing-melk", toIngredientId: "ing-havremelk" },
    ]);
  });
});

describe("addIngredientSwap", () => {
  it("legger til en ny regel og bevarer kategori-regler", () => {
    const next = addIngredientSwap([categoryRule], "ing-melk", "ing-havremelk");
    expect(next).toContainEqual(categoryRule);
    expect(next).toContainEqual({
      fromIngredientId: "ing-melk",
      toIngredientIds: ["ing-havremelk"],
    });
  });

  it("erstatter en eksisterende regel for samme kildeingrediens (ingen duplikat)", () => {
    const start = addIngredientSwap([], "ing-melk", "ing-havremelk");
    const next = addIngredientSwap(start, "ing-melk", "ing-soyamelk");
    expect(next).toEqual([{ fromIngredientId: "ing-melk", toIngredientIds: ["ing-soyamelk"] }]);
  });

  it("ignorerer no-op-bytte (fra === til)", () => {
    expect(addIngredientSwap([], "ing-melk", "ing-melk")).toEqual([]);
  });
});

describe("removeIngredientSwap", () => {
  it("fjerner kun den valgte ingrediens-regelen, kategori-regler urørt", () => {
    const rules = addIngredientSwap([categoryRule], "ing-melk", "ing-havremelk");
    const next = removeIngredientSwap(rules, "ing-melk");
    expect(next).toEqual([categoryRule]);
  });
});
