import { describe, expect, it } from "vitest";
import {
  crossCheckIngredientQuantities,
  parseSourceMassOrVolume,
} from "./quantityCrossCheck";
import type { RecipeIngredient } from "./recipe";

describe("parseSourceMassOrVolume", () => {
  it("parser heltall + masse-/volumenheter til kanonisk mengde", () => {
    expect(parseSourceMassOrVolume("200 g hvetemel")).toEqual({
      line: "200 g hvetemel",
      quantity: 200,
      unit: "g",
    });
    expect(parseSourceMassOrVolume("2 dl fløte")).toMatchObject({ quantity: 200, unit: "ml" });
    expect(parseSourceMassOrVolume("1 kg poteter")).toMatchObject({ quantity: 1000, unit: "g" });
    expect(parseSourceMassOrVolume("0,5 l melk")).toMatchObject({ quantity: 500, unit: "ml" });
    expect(parseSourceMassOrVolume("1 ss olje")).toMatchObject({ quantity: 15, unit: "ml" });
    expect(parseSourceMassOrVolume("2 ts salt")).toMatchObject({ quantity: 10, unit: "ml" });
  });

  it("tåler enhet som henger på tallet og engelske enhetsord", () => {
    expect(parseSourceMassOrVolume("200g mel")).toMatchObject({ quantity: 200, unit: "g" });
    expect(parseSourceMassOrVolume("100 grams sugar")).toMatchObject({ quantity: 100, unit: "g" });
    expect(parseSourceMassOrVolume("2 tbsp oil")).toMatchObject({ quantity: 30, unit: "ml" });
  });

  it("parser desimaler (komma og punktum) og brøker", () => {
    expect(parseSourceMassOrVolume("1,5 dl rømme")).toMatchObject({ quantity: 150, unit: "ml" });
    expect(parseSourceMassOrVolume("1.5 dl rømme")).toMatchObject({ quantity: 150, unit: "ml" });
    expect(parseSourceMassOrVolume("½ dl sirup")).toMatchObject({ quantity: 50, unit: "ml" });
    expect(parseSourceMassOrVolume("1/2 dl sirup")).toMatchObject({ quantity: 50, unit: "ml" });
    expect(parseSourceMassOrVolume("1 ½ dl vann")).toMatchObject({ quantity: 150, unit: "ml" });
    expect(parseSourceMassOrVolume("1 1/2 dl vann")).toMatchObject({ quantity: 150, unit: "ml" });
  });

  it("returnerer null for tellinger, ukjente enheter, intervaller og linjer uten ledende tall", () => {
    expect(parseSourceMassOrVolume("2 gulrøtter, i terninger")).toBeNull();
    expect(parseSourceMassOrVolume("2 fedd hvitløk")).toBeNull();
    expect(parseSourceMassOrVolume("1 cup red lentils")).toBeNull();
    expect(parseSourceMassOrVolume("4 oz butter")).toBeNull();
    expect(parseSourceMassOrVolume("2-3 dl vann")).toBeNull();
    expect(parseSourceMassOrVolume("2–3 dl vann")).toBeNull();
    expect(parseSourceMassOrVolume("2 til 3 dl vann")).toBeNull();
    expect(parseSourceMassOrVolume("salt etter behov")).toBeNull();
    expect(parseSourceMassOrVolume("Saft av 1 sitron")).toBeNull();
    expect(parseSourceMassOrVolume("0 g noe")).toBeNull();
  });
});

function ingredient(partial: Partial<RecipeIngredient>): RecipeIngredient {
  return { ingredientId: "ing-x", optional: false, ...partial } as RecipeIngredient;
}

describe("crossCheckIngredientQuantities", () => {
  it("godtar når alle eksplisitte kildemengder gjenfinnes kanonisk", () => {
    const lines = ["200 g mel", "2 dl melk", "1 cup lentils", "2 carrots"];
    const ingredients = [
      ingredient({ canonicalQuantity: 200, canonicalUnit: "g" }),
      ingredient({ canonicalQuantity: 200, canonicalUnit: "ml" }),
    ];
    expect(crossCheckIngredientQuantities(lines, ingredients)).toEqual([]);
  });

  it("flagger et kildetall som ikke finnes igjen i utkastet", () => {
    const lines = ["2 dl fløte"]; // 200 ml forventet
    const ingredients = [ingredient({ canonicalQuantity: 20, canonicalUnit: "ml" })];
    const mismatches = crossCheckIngredientQuantities(lines, ingredients);
    expect(mismatches).toHaveLength(1);
    expect(mismatches[0]).toMatchObject({ sourceQuantity: 200, unit: "ml" });
  });

  it("krever like mange like mengder (multiset, ikke bare tilstedeværelse)", () => {
    const lines = ["1 dl vann", "1 dl olje"]; // to × 100 ml
    const ingredients = [ingredient({ canonicalQuantity: 100, canonicalUnit: "ml" })];
    expect(crossCheckIngredientQuantities(lines, ingredients)).toHaveLength(1);
  });

  it("skiller masse og volum (200 g matcher ikke 200 ml)", () => {
    const lines = ["200 g smør"];
    const ingredients = [ingredient({ canonicalQuantity: 200, canonicalUnit: "ml" })];
    expect(crossCheckIngredientQuantities(lines, ingredients)).toHaveLength(1);
  });

  it("hopper over kilder uten deterministisk avlesbare mengder", () => {
    const lines = ["1 cup lentils", "2 carrots", "salt etter behov"];
    expect(crossCheckIngredientQuantities(lines, [])).toEqual([]);
  });
});
