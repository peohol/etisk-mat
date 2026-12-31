import { describe, expect, it } from "vitest";
import { type PortionLine, portionLineProblems } from "./portionLines";
import type { RecipeIngredient } from "./recipe";

/* Grensene står i INGREDIENT_LIMITS. Eksemplene er regnet ut for hånd. */
const line = (
  name: string,
  category: PortionLine["ingredient"]["category"],
  recipeLine: Partial<RecipeIngredient> = {},
  facts: Partial<PortionLine["ingredient"]> & { grams?: number } = {},
): PortionLine => {
  const { grams, ...ingredient } = facts;
  return {
    line: { ingredientId: "ing-x", optional: false, ...recipeLine },
    ingredient: { canonicalName: name, category, ...ingredient },
    grams,
  };
};
const codes = (entry: PortionLine, servings: number) =>
  portionLineProblems([entry], servings).map(({ code }) => code);

describe("mengder som bør ses på", () => {
  it.each([
    ["Spagetti", "korn", 250, 2, true], // 125 g hver, grensen er 110
    ["Spagetti", "korn", 250, 4, false], // 62,5 g
    ["Jasminris", "korn", 180, 2, true], // 90 g, grensen er 85
    ["Laks", "fisk_skalldyr", 540, 2, true], // 270 g, grensen er 260
    ["Lysing", "fisk_skalldyr", 540, 2, false], // 270 g, grensen for annen fisk er 400
    ["Kyllingfilet", "kjøtt", 1300, 4, true], // 325 g, grensen er 300
    ["Pastasaus", "annet", 1000, 1, false],
  ] as const)("%s: %s, %d g til %d", (name, category, grams, servings, isLarge) => {
    expect(codes(line(name, category, {}, { grams }), servings)).toEqual(
      isLarge ? ["large_ingredient"] : [],
    );
  });

  it("sier ingenting om råvaren når vekten er ukjent", () => {
    expect(codes(line("Spagetti", "korn"), 1)).toEqual([]);
  });

  it("finner gram som er skrevet av fra milliliter", () => {
    const cup = (grams: number, source: string, densityGramPerMl?: number) =>
      codes(
        line(
          "Matvare",
          "annet",
          { canonicalQuantity: grams, canonicalUnit: "g", sourceLines: [source] },
          densityGramPerMl === undefined ? {} : { densityGramPerMl },
        ),
        4,
      );
    // ½ kopp er 120 ml. Mel (0,6 g/ml) skulle vært 72 g.
    expect(cup(120, "½ cup (120 g) flour", 0.6)).toEqual(["grams_like_ml"]);
    expect(cup(72, "½ cup flour", 0.6)).toEqual([]);
    // Melk veier omtrent det samme som vann, så der er tallene like med rette.
    expect(cup(120, "½ cup (120 g) milk", 1.03)).toEqual([]);
    expect(cup(120, "½ cup (120 g) mystery")).toEqual([]);
  });

  it("sier fra om «liten» eller «stor» uten egen vekt", () => {
    const onion = (facts: Partial<PortionLine["ingredient"]>) =>
      codes(
        line(
          "Løk",
          "grønnsak",
          { displayQuantity: 1, displayUnit: "stk", note: "liten" },
          { gramPerPiece: 160, ...facts },
        ),
        4,
      );
    expect(onion({})).toEqual(["size_without_weight"]);
    expect(onion({ gramPerPieceBySize: { liten: 70 } })).toEqual([]);
  });
});
