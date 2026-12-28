import { describe, expect, it } from "vitest";
import { driedIngredientName, ingredientIdForCondition } from "./ingredientForm";

const INGREDIENTS = [
  { id: "ing-basilikum", canonicalName: "Basilikum" },
  { id: "ing-torket-basilikum", canonicalName: "Tørket basilikum" },
  { id: "ing-oregano", canonicalName: "Oregano" },
];
const pick = (ingredientId: string, condition?: string) =>
  ingredientIdForCondition({ ingredientId, condition }, INGREDIENTS);

describe("tørket og fersk urt er to ingredienser når begge finnes (#887)", () => {
  it("lar tilstanden på linjen avgjøre", () => {
    expect(pick("ing-basilikum", "tørket")).toBe("ing-torket-basilikum");
    expect(pick("ing-basilikum", "Tørket")).toBe("ing-torket-basilikum");
    expect(pick("ing-torket-basilikum", "fersk")).toBe("ing-basilikum");
    expect(pick("ing-basilikum", "fersk")).toBe("ing-basilikum");
    expect(pick("ing-torket-basilikum", "tørket")).toBe("ing-torket-basilikum");
  });

  it("gjetter ikke når tilstanden mangler eller paret ikke finnes", () => {
    expect(pick("ing-basilikum")).toBe("ing-basilikum");
    expect(pick("ing-torket-basilikum")).toBe("ing-torket-basilikum");
    expect(pick("ing-oregano", "tørket")).toBe("ing-oregano");
    expect(pick("ing-ukjent", "tørket")).toBe("ing-ukjent");
  });

  it("lager navnet paret kjennes på", () => {
    expect(driedIngredientName("Basilikum")).toBe("Tørket basilikum");
  });
});
