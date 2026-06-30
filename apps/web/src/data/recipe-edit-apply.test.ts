import { describe, expect, it } from "vitest";
import type { RecipeIngredient } from "@etisk-mat/domain";
import {
  buildEditedIngredientLine,
  buildOverrideIngredients,
  isUnitUsableForLine,
  resolvableUnitsForLine,
  type IngredientEditFacts,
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

/** En delenhet-linje (f.eks. «2 fedd» hvitløk) med kildebelagt kanonisk masse. */
const feddLine = (id: string, count: number, grams: number): RecipeIngredient =>
  ({
    ingredientId: id,
    displayQuantity: count,
    displayUnit: "stk",
    countedUnit: "fedd",
    canonicalQuantity: grams,
    canonicalUnit: "g",
  }) as RecipeIngredient;

/** En telt vare uten kjent masse (stk uten kanonisk). */
const bareStkLine = (id: string, count: number): RecipeIngredient =>
  ({ ingredientId: id, displayQuantity: count, displayUnit: "stk" }) as RecipeIngredient;

describe("isUnitUsableForLine (Codex P2: kun oppløsbare enheter)", () => {
  it("g er alltid oppløsbar", () => {
    expect(isUnitUsableForLine("g", {}, gLine("x", 100))).toBe(true);
  });

  it("ml/ts/ss krever tetthet", () => {
    expect(isUnitUsableForLine("ml", {}, gLine("x", 100))).toBe(false);
    expect(isUnitUsableForLine("ml", { densityGramPerMl: 1 }, gLine("x", 100))).toBe(true);
    expect(isUnitUsableForLine("ts", { densityGramPerMl: 0.6 }, gLine("x", 100))).toBe(true);
  });

  it("stk hel vare krever standardvekt (eller skalerbar eksplisitt masse)", () => {
    expect(isUnitUsableForLine("stk", {}, bareStkLine("x", 1))).toBe(false);
    expect(isUnitUsableForLine("stk", { gramPerPiece: 60 }, bareStkLine("x", 1))).toBe(true);
    // gLine har eksplisitt masse (100 g) → skalerbar, så stk er oppløsbar.
    expect(isUnitUsableForLine("stk", {}, gLine("x", 100))).toBe(true);
  });

  it("delenhet-linje krever delenhet-vekt (eller eksplisitt masse)", () => {
    // feddLine har eksplisitt kanonisk masse → oppløsbar selv uten gramPerCountedUnit.
    expect(isUnitUsableForLine("stk", {}, feddLine("hvitlok", 2, 6))).toBe(true);
    expect(
      isUnitUsableForLine("stk", { gramPerCountedUnit: { fedd: 3 } }, bareStkLine("hvitlok", 2)),
    ).toBe(false); // bareStk har ingen countedUnit
  });
});

describe("resolvableUnitsForLine", () => {
  it("uten fakta: kun g (+ stk hvis eksplisitt masse)", () => {
    expect(resolvableUnitsForLine({}, gLine("x", 100))).toEqual(["g", "stk"]);
  });

  it("med tetthet: g/ml/ts/ss (+ stk hvis eksplisitt masse)", () => {
    expect(resolvableUnitsForLine({ densityGramPerMl: 1 }, gLine("x", 100))).toEqual([
      "g",
      "ml",
      "ts",
      "ss",
      "stk",
    ]);
  });
});

describe("buildEditedIngredientLine", () => {
  it("g: kanonisk = visningsmengde (1:1)", () => {
    const line = buildEditedIngredientLine(gLine("ing-x", 100), {
      displayQuantity: 150,
      displayUnit: "g",
    });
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

  it("delenhet (fedd): beholder countedUnit og bruker DELENHET-vekt, ikke hel-vare-vekt (Codex P2)", () => {
    const facts: IngredientEditFacts = { gramPerCountedUnit: { fedd: 3 }, gramPerPiece: 45 };
    const line = buildEditedIngredientLine(
      feddLine("hvitlok", 2, 6),
      { displayQuantity: 3, displayUnit: "stk" },
      facts,
    );
    expect(line.countedUnit).toBe("fedd");
    expect(line.canonicalQuantity).toBe(9); // 3 × 3 g/fedd, IKKE 3 × 45 g
    expect(line.canonicalUnit).toBe("g");
  });

  it("stk MED standardvekt → kanonisk gram", () => {
    const line = buildEditedIngredientLine(
      bareStkLine("ing-egg", 1),
      { displayQuantity: 3, displayUnit: "stk" },
      { gramPerPiece: 60 },
    );
    expect(line.canonicalQuantity).toBe(180);
  });

  it("skalerer eksisterende eksplisitt masse proporsjonalt ved stk-endring", () => {
    // feddLine: 2 fedd = 6 g (3 g/fedd implisitt). Uten gramPerCountedUnit-fakta skalerer vi massen.
    const line = buildEditedIngredientLine(feddLine("hvitlok", 2, 6), {
      displayQuantity: 4,
      displayUnit: "stk",
    });
    expect(line.canonicalQuantity).toBe(12); // 6 × (4/2)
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
    expect(result[1]?.displayQuantity).toBe(50);
  });

  it("bygger oppå den gjeldende (overlagte) lista – andre lagring overskriver ikke første", () => {
    // «original» her er den ALLEREDE overlagte lista (ing-a er 200 g fra forrige lagring).
    const overlaid = [gLine("ing-a", 200), gLine("ing-b", 50)];
    const edits = new Map<number, LineEditState>([
      [1, { quantity: { displayQuantity: 70, displayUnit: "g" } }],
    ]);
    const result = buildOverrideIngredients(overlaid, edits, new Map());
    expect(result[0]?.displayQuantity).toBe(200); // bevart fra forrige redigering
    expect(result[1]?.displayQuantity).toBe(70);
  });
});
