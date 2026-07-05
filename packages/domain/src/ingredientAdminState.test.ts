import { describe, expect, it } from "vitest";
import { IngredientAdminState, deletedIngredientKeys } from "./ingredientAdminState";

const TS = "2026-07-05T00:00:00.000Z";

describe("IngredientAdminState", () => {
  it("godtar en gyldig overleggspost", () => {
    const parsed = IngredientAdminState.parse({ ingredientKey: "ing-mvt-yoghurt", createdAt: TS });
    expect(parsed.ingredientKey).toBe("ing-mvt-yoghurt");
  });

  it("avviser tom ingredientKey", () => {
    expect(() => IngredientAdminState.parse({ ingredientKey: "", createdAt: TS })).toThrow();
  });
});

describe("deletedIngredientKeys", () => {
  it("bygger settet med slettede fixture-id-er", () => {
    const keys = deletedIngredientKeys([
      { ingredientKey: "ing-mvt-yoghurt", createdAt: TS },
      { ingredientKey: "ing-pico-de-gallo", createdAt: TS },
    ]);
    expect(keys.has("ing-mvt-yoghurt")).toBe(true);
    expect(keys.has("ing-pico-de-gallo")).toBe(true);
    expect(keys.has("ing-gulrot")).toBe(false);
  });

  it("gir et tomt sett for en tom liste", () => {
    expect(deletedIngredientKeys([]).size).toBe(0);
  });
});
