import { describe, expect, it } from "vitest";
import type { RecipeIngredient } from "@etisk-mat/domain";
import {
  buildEditedIngredientLine,
  buildOverrideIngredients,
  type LineEditState,
} from "./recipe-edit-apply";

const gLine = (id: string, grams: number): RecipeIngredient =>
  ({
    ingredientId: id,
    displayQuantity: grams,
    displayUnit: "g",
    canonicalQuantity: grams,
    canonicalUnit: "g",
  }) as RecipeIngredient;

describe("buildEditedIngredientLine", () => {
  it("g: kanonisk = visningsmengde (1:1)", () => {
    const line = buildEditedIngredientLine(gLine("ing-x", 100), {
      displayQuantity: 150,
      displayUnit: "g",
    });
    expect(line.displayQuantity).toBe(150);
    expect(line.canonicalQuantity).toBe(150);
    expect(line.canonicalUnit).toBe("g");
  });

  it("ss → ml (× 15)", () => {
    const line = buildEditedIngredientLine(gLine("ing-x", 100), {
      displayQuantity: 2,
      displayUnit: "ss",
    });
    expect(line.canonicalQuantity).toBe(30);
    expect(line.canonicalUnit).toBe("ml");
  });

  it("stk MED standardvekt → kanonisk gram", () => {
    const line = buildEditedIngredientLine(
      gLine("ing-egg", 100),
      { displayQuantity: 3, displayUnit: "stk" },
      { gramPerPiece: 60 },
    );
    expect(line.canonicalQuantity).toBe(180);
    expect(line.canonicalUnit).toBe("g");
  });

  it("stk UTEN standardvekt → ingen kanonisk mengde (ADR 0029)", () => {
    const line = buildEditedIngredientLine(gLine("ing-ukjent", 100), {
      displayQuantity: 2,
      displayUnit: "stk",
    });
    expect(line.displayQuantity).toBe(2);
    expect(line.canonicalQuantity).toBeUndefined();
  });

  it("bevarer ikke-mengde-felt (pynt/form)", () => {
    const original = { ...gLine("ing-x", 50), isGarnish: true, form: "finhakket" } as RecipeIngredient;
    const line = buildEditedIngredientLine(original, { displayQuantity: 75, displayUnit: "g" });
    expect(line.isGarnish).toBe(true);
    expect(line.form).toBe("finhakket");
  });
});

describe("buildOverrideIngredients", () => {
  const original = [gLine("ing-a", 100), gLine("ing-b", 50), gLine("ing-c", 25)];

  it("dropper fjernede linjer og bevarer rekkefølgen", () => {
    const edits = new Map<number, LineEditState>([[1, { removed: true }]]);
    const result = buildOverrideIngredients(original, edits, new Map());
    expect(result.map((l) => l.ingredientId)).toEqual(["ing-a", "ing-c"]);
  });

  it("bygger om mengde-endrede linjer, beholder uendrede", () => {
    const edits = new Map<number, LineEditState>([
      [0, { quantity: { displayQuantity: 200, displayUnit: "g" } }],
    ]);
    const result = buildOverrideIngredients(original, edits, new Map());
    expect(result[0]?.displayQuantity).toBe(200);
    expect(result[0]?.canonicalQuantity).toBe(200);
    expect(result[1]?.displayQuantity).toBe(50); // uendret
  });

  it("bruker standardvekt for stk-linjer ved omregning", () => {
    const edits = new Map<number, LineEditState>([
      [0, { quantity: { displayQuantity: 2, displayUnit: "stk" } }],
    ]);
    const facts = new Map([["ing-a", { gramPerPiece: 70 }]]);
    const result = buildOverrideIngredients(original, edits, facts);
    expect(result[0]?.canonicalQuantity).toBe(140);
  });
});
