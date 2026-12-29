import { describe, expect, it } from "vitest";
import { buildFasitIngredientBasis, diffFasitIngredientBasis } from "./fasitIngredientBasis";

const borrow = (ingredientId: string, nutritionFromId = "ing-mvt-melk") => ({
  ingredientId,
  nutritionFromId,
  rationale: "Samme vare.",
});
const data = {
  dataBorrows: [borrow("ing-b"), borrow("ing-a")],
  nutritionSnapshots: [],
  notApplicableGaps: [
    { ingredientId: "ing-oregano", dimension: "environment" as const },
    { ingredientId: "ing-kulor", dimension: "nutrition" as const },
  ],
  deletedIngredientIds: ["ing-y", "ing-x"],
};
const NO_DIFF = { added: [], changed: [], removed: [] };

describe("ingrediensgrunnlaget fasiten regnes mot (#884)", () => {
  it("sorterer innholdet, så samme data gir samme fil", () => {
    const basis = buildFasitIngredientBasis(data, "t", "DB");
    expect(basis.dataBorrows.map((row) => row.ingredientId)).toEqual(["ing-a", "ing-b"]);
    expect(basis.notApplicableGaps.map((gap) => gap.ingredientId)).toEqual([
      "ing-kulor",
      "ing-oregano",
    ]);
    expect(basis.deletedIngredientIds).toEqual(["ing-x", "ing-y"]);
    expect(diffFasitIngredientBasis(basis, data)).toEqual(NO_DIFF);
  });

  it("avviser samme ingrediens to ganger", () => {
    const twice = { ...data, dataBorrows: [borrow("ing-a"), borrow("ing-a", "ing-mvt-egg")] };
    expect(() => buildFasitIngredientBasis(twice, "t", "DB")).toThrow(/to ganger/);
  });

  it("sier hva som er nytt, endret og fjernet siden eksporten", () => {
    const current = {
      ...data,
      dataBorrows: [borrow("ing-a", "ing-mvt-egg"), borrow("ing-c")],
      notApplicableGaps: data.notApplicableGaps.slice(0, 1),
      deletedIngredientIds: ["ing-x"],
    };
    expect(diffFasitIngredientBasis(data, current)).toEqual({
      added: ["datalån ing-c"],
      changed: ["datalån ing-a"],
      removed: ["datalån ing-b", "ikke aktuelt ing-kulor::nutrition", "slettet ing-y"],
    });
    expect(diffFasitIngredientBasis(undefined, data).added).toHaveLength(6);
  });
});
