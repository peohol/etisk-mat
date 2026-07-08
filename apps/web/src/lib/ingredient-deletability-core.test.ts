import { describe, expect, it } from "vitest";
import { ingredientDeletability } from "./ingredient-deletability-core";

// Ekte uuid-er (ikke fixture-id-er) så testen er uavhengig av den deterministiske
// fixture-id→uuid-hashen (resolveIngredientStorageId er identitet for uuid-er).
const INGREDIENT_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";

describe("ingredientDeletability (ADR 0167, endret av ADR 0174)", () => {
  it("ubrukt, ikke i pipeline-kø → slettbar", () => {
    const result = ingredientDeletability({
      ingredientId: INGREDIENT_ID,
      recipes: [],
      recipeIngredientIds: [],
    });
    expect(result).toEqual({ unused: true, deletable: true });
  });

  it("brukt i en oppskrift → verken ubrukt eller slettbar", () => {
    const result = ingredientDeletability({
      ingredientId: INGREDIENT_ID,
      recipes: [{ ingredients: [{ ingredientId: INGREDIENT_ID }] }],
      recipeIngredientIds: [],
    });
    expect(result).toEqual({ unused: false, deletable: false });
  });

  it("ubrukt utlåner er NÅ slettbar – lånet kaskaderes til hull (ADR 0174)", () => {
    // Tidligere (ADR 0167) blokkerte utlåner-status slettingen; nå tillates den og låntakerne
    // beskjæres til hull av `dropBorrowsFromDeletedLenders`. Kjernen bryr seg ikke lenger om datalån.
    const result = ingredientDeletability({
      ingredientId: INGREDIENT_ID,
      recipes: [],
      recipeIngredientIds: [],
    });
    expect(result).toEqual({ unused: true, deletable: true });
  });

  it("ubrukt, men står i en pipeline-publisert (ikke ennå live-allowlistet) oppskrift → ikke slettbar", () => {
    const result = ingredientDeletability({
      ingredientId: INGREDIENT_ID,
      recipes: [],
      recipeIngredientIds: [INGREDIENT_ID],
    });
    expect(result).toEqual({ unused: true, deletable: false });
  });

  it("en annen ingrediens' pipeline-status påvirker ikke denne", () => {
    const result = ingredientDeletability({
      ingredientId: INGREDIENT_ID,
      recipes: [],
      recipeIngredientIds: [OTHER_ID],
    });
    expect(result).toEqual({ unused: true, deletable: true });
  });
});
