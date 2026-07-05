import { describe, expect, it } from "vitest";
import { ingredientDeletability } from "./ingredient-deletability-core";

// Ekte uuid-er (ikke fixture-id-er) så testen er uavhengig av den deterministiske
// fixture-id→uuid-hashen (resolveIngredientStorageId er identitet for uuid-er).
const INGREDIENT_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";

describe("ingredientDeletability (ADR 0167)", () => {
  it("ubrukt, ingen datalån, ikke i pipeline-kø → slettbar", () => {
    const result = ingredientDeletability({
      ingredientId: INGREDIENT_ID,
      dbBorrows: [],
      recipes: [],
      recipeIngredientIds: [],
    });
    expect(result).toEqual({ unused: true, deletable: true });
  });

  it("brukt i en oppskrift → verken ubrukt eller slettbar", () => {
    const result = ingredientDeletability({
      ingredientId: INGREDIENT_ID,
      dbBorrows: [],
      recipes: [{ ingredients: [{ ingredientId: INGREDIENT_ID }] }],
      recipeIngredientIds: [],
    });
    expect(result).toEqual({ unused: false, deletable: false });
  });

  it("ubrukt, men er en AKTIV datalån-utlåner → ikke slettbar", () => {
    const result = ingredientDeletability({
      ingredientId: INGREDIENT_ID,
      dbBorrows: [
        {
          ingredientId: OTHER_ID,
          nutritionFromId: INGREDIENT_ID,
          densityFromId: INGREDIENT_ID,
          rationale: "test",
        },
      ],
      recipes: [],
      recipeIngredientIds: [],
    });
    expect(result).toEqual({ unused: true, deletable: false });
  });

  it("ubrukt, men står i en pipeline-publisert (ikke ennå live-allowlistet) oppskrift → ikke slettbar", () => {
    const result = ingredientDeletability({
      ingredientId: INGREDIENT_ID,
      dbBorrows: [],
      recipes: [],
      recipeIngredientIds: [INGREDIENT_ID],
    });
    expect(result).toEqual({ unused: true, deletable: false });
  });

  it("en annen ingrediens' datalån/pipeline-status påvirker ikke denne", () => {
    const result = ingredientDeletability({
      ingredientId: INGREDIENT_ID,
      dbBorrows: [
        { ingredientId: INGREDIENT_ID, nutritionFromId: OTHER_ID, rationale: "test" },
      ],
      recipes: [],
      recipeIngredientIds: [OTHER_ID],
    });
    expect(result).toEqual({ unused: true, deletable: true });
  });
});
