import { describe, expect, it } from "vitest";
import type { Ingredient, Recipe, RecipeIngredient } from "@etisk-mat/domain";
import {
  estimateRecipeTotalMassGrams,
  estimateServingMassGrams,
  resolveIngredientMassGrams,
  resolveRecipeIngredientMasses,
  resolveRecipeMassLines,
  unresolvedLineUpperBoundGrams,
  MAX_PLAUSIBLE_FOOD_DENSITY_G_PER_ML,
} from "./index";
import { weightFactUsed } from "./mass";

const TS = "2026-06-01T00:00:00.000Z";

function makeIngredient(id: string, densityGramPerMl?: number, gramPerPiece?: number): Ingredient {
  return {
    id,
    canonicalName: id,
    slug: id,
    category: "annet",
    ...(densityGramPerMl !== undefined ? { densityGramPerMl } : {}),
    ...(gramPerPiece !== undefined ? { gramPerPiece } : {}),
    evidenceIds: [],
    status: "draft",
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  };
}

function makeLine(
  ingredientId: string,
  canonicalUnit: "g" | "ml",
  canonicalQuantity: number,
): RecipeIngredient {
  return {
    ingredientId,
    displayQuantity: canonicalQuantity,
    displayUnit: canonicalUnit,
    canonicalQuantity,
    canonicalUnit,
    optional: false,
  };
}

function makeRecipe(lines: RecipeIngredient[], servings = 2): Recipe {
  return {
    id: "recipe-1",
    title: "Testoppskrift",
    slug: "testoppskrift",
    servings,
    ingredients: lines,
    equipment: [],
    preparationSteps: [],
    cookingSteps: [],
    steps: ["Bland alt sammen."],
    source: {
      id: "src-1",
      sourceType: "manual_entry",
      title: "Testkilde",
      retrievedAt: TS,
      retrievalMethod: "manual",
      reliabilityTier: "unknown",
    },
    scores: [],
    tags: [],
    status: "draft",
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  };
}

describe("resolveIngredientMassGrams", () => {
  it("g → g: returnerer canonicalQuantity direkte", () => {
    const result = resolveIngredientMassGrams(makeLine("ing-1", "g", 120), makeIngredient("ing-1"));
    expect(result.ok).toBe(true);
    expect(result.grams).toBe(120);
    expect(result.reason).toBeUndefined();
    expect(result.ingredientId).toBe("ing-1");
    expect(result.assumptions.length).toBeGreaterThan(0);
  });

  it("ml + tetthet → g: multipliserer med densityGramPerMl", () => {
    const result = resolveIngredientMassGrams(
      makeLine("ing-1", "ml", 200),
      makeIngredient("ing-1", 1.03),
    );
    expect(result.ok).toBe(true);
    expect(result.grams).toBeCloseTo(206, 6);
  });

  it("ml uten tetthet → missing_density (kaster ikke)", () => {
    const result = resolveIngredientMassGrams(
      makeLine("ing-1", "ml", 200),
      makeIngredient("ing-1"),
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("missing_density");
    expect(result.grams).toBeUndefined();
    expect(result.assumptions.length).toBeGreaterThan(0);
  });

  it("stk uten kanonisk masse → missing_canonical_mass (kaster ikke, ADR 0029)", () => {
    const countLine: RecipeIngredient = {
      ingredientId: "ing-kapsel",
      displayQuantity: 3,
      displayUnit: "stk",
      optional: false,
    };
    const result = resolveIngredientMassGrams(countLine, makeIngredient("ing-kapsel"));
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("missing_canonical_mass");
    expect(result.grams).toBeUndefined();
    expect(result.assumptions.length).toBeGreaterThan(0);
  });

  it("bevisst mengdeløs linje («etter smak») → unspecified_quantity, ikke missing_canonical_mass", () => {
    const toTaste: RecipeIngredient = {
      ingredientId: "ing-salt",
      unspecifiedQuantity: true,
      optional: false,
    };
    const result = resolveIngredientMassGrams(toTaste, makeIngredient("ing-salt"));
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("unspecified_quantity");
    expect(result.grams).toBeUndefined();
  });

  it("hel-vare stk med standardvekt → antall × gramPerPiece (ADR 0060)", () => {
    const wholeLine: RecipeIngredient = {
      ingredientId: "ing-lok",
      displayQuantity: 2,
      displayUnit: "stk",
      optional: false,
    };
    const result = resolveIngredientMassGrams(wholeLine, makeIngredient("ing-lok", undefined, 160));
    expect(result.ok).toBe(true);
    expect(result.grams).toBe(320);
  });

  it("store og små stykker får kildens vekt for størrelsen, ellers standardvekten (#918)", () => {
    // Matvaretabellen 06.004: stor 100 g, liten 30 g, middels 55 g.
    const potato: Ingredient = {
      ...makeIngredient("ing-potet", undefined, 55),
      gramPerPieceBySize: { liten: 30, stor: 100 },
    };
    const line = (overrides: Partial<RecipeIngredient>): RecipeIngredient => ({
      ingredientId: "ing-potet",
      displayQuantity: 2,
      displayUnit: "stk",
      optional: false,
      ...overrides,
    });
    const grams = (overrides: Partial<RecipeIngredient>) =>
      resolveIngredientMassGrams(line(overrides), potato).grams;

    expect(grams({ note: "store bakepoteter", sourceLines: ["2 large baking potatoes"] })).toBe(
      200,
    );
    expect(grams({ sourceLines: ["2 small potatoes"] })).toBe(60);
    expect(grams({ displayQuantity: 3, sourceLines: ["3 potatoes"] })).toBe(165);
    expect(grams({ note: "middels store" })).toBe(110);
    // Vekten oppskriften selv oppgir, gjelder alltid.
    expect(grams({ note: "store", canonicalQuantity: 500, canonicalUnit: "g" })).toBe(500);
  });

  it("telt delenhet (countedUnit) uten eksplisitt masse → missing_canonical_mass, IKKE gramPerPiece (ADR 0099)", () => {
    // «2 fedd» hvitløk: gramPerPiece er den hele løken (45 g) og må ikke brukes for fedd.
    const cloveLine: RecipeIngredient = {
      ingredientId: "ing-hvitlok",
      displayQuantity: 2,
      displayUnit: "stk",
      countedUnit: "fedd",
      optional: false,
    };
    const result = resolveIngredientMassGrams(
      cloveLine,
      makeIngredient("ing-hvitlok", undefined, 45),
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("missing_canonical_mass");
    expect(result.grams).toBeUndefined();
    expect(result.assumptions[0]).toContain("fedd");
  });

  it("telt delenhet (countedUnit) MED eksplisitt masse → bruker canonicalQuantity, ikke gramPerPiece (ADR 0099)", () => {
    const cloveLine: RecipeIngredient = {
      ingredientId: "ing-hvitlok",
      displayQuantity: 2,
      displayUnit: "stk",
      countedUnit: "fedd",
      canonicalQuantity: 6,
      canonicalUnit: "g",
      optional: false,
    };
    const result = resolveIngredientMassGrams(
      cloveLine,
      makeIngredient("ing-hvitlok", undefined, 45),
    );
    expect(result.ok).toBe(true);
    expect(result.grams).toBe(6); // 6 g, ikke 2 × 45 = 90 g
  });

  it("telt delenhet MED kildebelagt standardvekt per delenhet → antall × gramPerCountedUnit (ADR 0123)", () => {
    // «2 fedd» hvitløk med kildebelagt «1 fedd = 3 g» → 6 g, IKKE 2 × 45 (hel løk).
    const cloveLine: RecipeIngredient = {
      ingredientId: "ing-hvitlok",
      displayQuantity: 2,
      displayUnit: "stk",
      countedUnit: "fedd",
      optional: false,
    };
    const garlic: Ingredient = {
      ...makeIngredient("ing-hvitlok", undefined, 45),
      gramPerCountedUnit: { fedd: 3 },
    };
    const result = resolveIngredientMassGrams(cloveLine, garlic);
    expect(result.ok).toBe(true);
    expect(result.grams).toBe(6);
    expect(result.assumptions[0]).toContain("g/fedd");
  });

  it("eksplisitt canonicalQuantity har forrang over gramPerCountedUnit (ADR 0123)", () => {
    const cloveLine: RecipeIngredient = {
      ingredientId: "ing-hvitlok",
      displayQuantity: 2,
      displayUnit: "stk",
      countedUnit: "fedd",
      canonicalQuantity: 5,
      canonicalUnit: "g",
      optional: false,
    };
    const garlic: Ingredient = {
      ...makeIngredient("ing-hvitlok", undefined, 45),
      gramPerCountedUnit: { fedd: 3 },
    };
    const result = resolveIngredientMassGrams(cloveLine, garlic);
    expect(result.ok).toBe(true);
    expect(result.grams).toBe(5); // eksplisitt linje-masse, ikke 2 × 3
  });

  it("telt delenhet UTEN matchende gramPerCountedUnit → fortsatt missing_canonical_mass", () => {
    const cloveLine: RecipeIngredient = {
      ingredientId: "ing-hvitlok",
      displayQuantity: 2,
      displayUnit: "stk",
      countedUnit: "fedd",
      optional: false,
    };
    // Standardvekt finnes for «skive», men ikke «fedd» → ingen massebidrag (ingen hel-vare-fallback).
    const garlic: Ingredient = {
      ...makeIngredient("ing-hvitlok", undefined, 45),
      gramPerCountedUnit: { skive: 10 },
    };
    const result = resolveIngredientMassGrams(cloveLine, garlic);
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("missing_canonical_mass");
  });
});

describe("ris målt ferdig kokt (#932)", () => {
  // Matvaretabellen: ris 343 kcal tørr og 111 kokt. FAO: kokt ris 0,73 g/ml. Tørr ris 0,8 g/ml.
  const rice: Ingredient = {
    ...makeIngredient("ris", 0.8),
    cookedForm: { dryFraction: 111 / 343, densityGramPerMl: 0.73 },
  };
  const cooked = {
    ...makeLine("ris", "ml", 474),
    condition: "kokt",
    sourceLines: ["2 cups cooked rice"],
  };

  it("«2 cups cooked rice» er 112 g tørr ris og 384 kcal", () => {
    // 474 × 0,73 = 346 g kokt. 346 × 111 ÷ 343 = 112 g tørr. 112 × 3,43 = 384 kcal.
    const { grams, assumptions } = resolveIngredientMassGrams(cooked, rice);
    expect(grams).toBeCloseTo(111.98, 2);
    expect(((grams ?? 0) / 100) * 343).toBeCloseTo(384.1, 1);
    expect(assumptions.join(" ")).toContain("Målt kokt");
    // Linjen bygger ikke på tettheten til den tørre risen, så den skal ikke meldes som brukt.
    expect(weightFactUsed(cooked, rice)).toBeUndefined();
  });

  it("300 g kokt ris er 97 g tørr", () => {
    const line = { ...cooked, ...makeLine("ris", "g", 300) };
    expect(resolveIngredientMassGrams(line, rice).grams).toBeCloseTo(97.08, 2);
  });

  it("er det ikke avgjort om risen er målt kokt, er vekten ukjent", () => {
    const line = { ...cooked, sourceLines: ["2 cups day-old rice"] };
    const undecided = { ok: false, reason: "undecided_measured_form" };
    expect(resolveIngredientMassGrams(line, rice)).toMatchObject(undecided);
    const decided = { ...line, measuredAs: "cooked" as const };
    expect(resolveIngredientMassGrams(decided, rice).grams).toBeCloseTo(111.98, 2);
  });

  it("tørr ris er uendret", () => {
    expect(resolveIngredientMassGrams(makeLine("ris", "ml", 237), rice).grams).toBeCloseTo(189.6);
    const dry = { ...cooked, condition: "tørr", sourceLines: ["2 cups uncooked rice"] };
    expect(resolveIngredientMassGrams(dry, rice).grams).toBeCloseTo(379.2);
    expect(weightFactUsed(dry, rice)).toBe("densityGramPerMl");
  });
});

describe("resolveRecipeIngredientMasses", () => {
  it("manglende ingrediens → missing_ingredient", () => {
    const recipe = makeRecipe([makeLine("ing-x", "g", 50)]);
    const results = resolveRecipeIngredientMasses(recipe, new Map());
    expect(results).toHaveLength(1);
    expect(results[0]?.ok).toBe(false);
    expect(results[0]?.reason).toBe("missing_ingredient");
    expect(results[0]?.ingredientId).toBe("ing-x");
  });

  it("bevarer rekkefølge og kobler riktig ingrediens", () => {
    const recipe = makeRecipe([makeLine("a", "g", 10), makeLine("b", "ml", 20)]);
    const byId = new Map<string, Ingredient>([
      ["a", makeIngredient("a")],
      ["b", makeIngredient("b", 2)],
    ]);
    const results = resolveRecipeIngredientMasses(recipe, byId);
    expect(results.map((r) => r.ingredientId)).toEqual(["a", "b"]);
    expect(results[0]?.grams).toBe(10);
    expect(results[1]?.grams).toBeCloseTo(40, 6);
  });
});

describe("estimateRecipeTotalMassGrams", () => {
  it("summerer når alt kan løses (ok = true)", () => {
    const recipe = makeRecipe([makeLine("a", "g", 100), makeLine("b", "ml", 50)]);
    const byId = new Map<string, Ingredient>([
      ["a", makeIngredient("a")],
      ["b", makeIngredient("b", 1.2)],
    ]);
    const estimate = estimateRecipeTotalMassGrams(recipe, byId);
    expect(estimate.ok).toBe(true);
    expect(estimate.totalGrams).toBeCloseTo(160, 6);
    expect(estimate.resolvedCount).toBe(2);
    expect(estimate.totalCount).toBe(2);
    expect(estimate.unresolved).toHaveLength(0);
  });

  it("gir delsum og ok = false når noen ingredienser mangler tetthet", () => {
    const recipe = makeRecipe([
      makeLine("a", "g", 100),
      makeLine("b", "ml", 100),
      makeLine("c", "ml", 50),
    ]);
    const byId = new Map<string, Ingredient>([
      ["a", makeIngredient("a")],
      ["b", makeIngredient("b", 1)],
      ["c", makeIngredient("c")], // mangler tetthet
    ]);
    const estimate = estimateRecipeTotalMassGrams(recipe, byId);
    expect(estimate.ok).toBe(false);
    expect(estimate.totalGrams).toBeCloseTo(200, 6); // 100 g + 100 ml*1 g/ml; c utelatt
    expect(estimate.resolvedCount).toBe(2);
    expect(estimate.totalCount).toBe(3);
    expect(estimate.unresolved).toHaveLength(1);
    expect(estimate.unresolved[0]?.ingredientId).toBe("c");
    expect(estimate.unresolved[0]?.reason).toBe("missing_density");
  });
});

describe("estimateServingMassGrams", () => {
  it("total masse / servings gir riktig porsjonsmasse", () => {
    const recipe = makeRecipe([makeLine("a", "g", 100), makeLine("b", "g", 100)], 4);
    const byId = new Map<string, Ingredient>([
      ["a", makeIngredient("a")],
      ["b", makeIngredient("b")],
    ]);
    const est = estimateServingMassGrams(recipe, byId);
    expect(est.totalResolvedMassGrams).toBeCloseTo(200, 6);
    expect(est.servings).toBe(4);
    expect(est.estimatedServingMassGrams).toBeCloseTo(50, 6); // 200 / 4
    expect(est.massCoverage).toBeCloseTo(1, 6);
    expect(est.complete).toBe(true);
    expect(est.unresolvedMassLines).toHaveLength(0);
  });

  it("ml + tetthet inngår i porsjonsmassen", () => {
    const recipe = makeRecipe([makeLine("a", "ml", 200)], 2);
    const byId = new Map<string, Ingredient>([["a", makeIngredient("a", 1.5)]]); // 200*1.5 = 300 g
    const est = estimateServingMassGrams(recipe, byId);
    expect(est.totalResolvedMassGrams).toBeCloseTo(300, 6);
    expect(est.estimatedServingMassGrams).toBeCloseTo(150, 6); // 300 / 2
  });

  it("uløst linje gir ufullstendig porsjonsmasse (delsum) og lavere dekning", () => {
    const recipe = makeRecipe([makeLine("a", "g", 100), makeLine("b", "ml", 100)], 2);
    const byId = new Map<string, Ingredient>([
      ["a", makeIngredient("a")],
      ["b", makeIngredient("b")], // ml uten tetthet → uløst
    ]);
    const est = estimateServingMassGrams(recipe, byId);
    expect(est.complete).toBe(false);
    expect(est.totalResolvedMassGrams).toBeCloseTo(100, 6); // bare a
    expect(est.estimatedServingMassGrams).toBeCloseTo(50, 6); // 100 / 2 (delsum)
    expect(est.massCoverage).toBeCloseTo(0.5, 6);
    expect(est.unresolvedMassLines).toHaveLength(1);
    expect(est.unresolvedMassLines[0]?.reason).toBe("missing_density");
  });
});

describe("resolveRecipeMassLines", () => {
  it("deler i løste og uløste linjer med aggregater, i rekkefølge", () => {
    const recipe = makeRecipe([
      makeLine("a", "g", 100),
      makeLine("b", "ml", 100), // ml uten tetthet → uløst
      makeLine("c", "g", 50),
    ]);
    const byId = new Map<string, Ingredient>([
      ["a", makeIngredient("a")],
      ["b", makeIngredient("b")],
      ["c", makeIngredient("c")],
    ]);
    const r = resolveRecipeMassLines(recipe, byId);
    expect(r.resolvedMassLines).toEqual([
      { ingredientId: "a", grams: 100, lineIndex: 0 },
      { ingredientId: "c", grams: 50, lineIndex: 2 },
    ]);
    // ml-linje uten tetthet: vi kjenner volumet (100 ml) ⇒ øvre masse-grense = 100 × maks tetthet.
    expect(r.unresolvedMassLines).toEqual([
      { ingredientId: "b", lineIndex: 1, reason: "missing_density", upperBoundGrams: 200 },
    ]);
    expect(r.totalLines).toBe(3);
    expect(r.resolvedLines).toBe(2);
    expect(r.totalResolvedMassGrams).toBeCloseTo(150, 6);
  });

  it("manglende ingrediens gir missing_ingredient", () => {
    const r = resolveRecipeMassLines(makeRecipe([makeLine("x", "g", 10)]), new Map());
    expect(r.resolvedMassLines).toHaveLength(0);
    expect(r.unresolvedMassLines[0]?.reason).toBe("missing_ingredient");
  });

  it("telt stk-linje uten masse degraderer grasiøst (delsum + missing_canonical_mass)", () => {
    const countLine: RecipeIngredient = {
      ingredientId: "kapsel",
      displayQuantity: 3,
      displayUnit: "stk",
      optional: false,
    };
    const recipe = makeRecipe([makeLine("a", "g", 100), countLine]);
    const byId = new Map<string, Ingredient>([
      ["a", makeIngredient("a")],
      ["kapsel", makeIngredient("kapsel")],
    ]);
    const r = resolveRecipeMassLines(recipe, byId);
    expect(r.resolvedMassLines).toEqual([{ ingredientId: "a", grams: 100, lineIndex: 0 }]);
    expect(r.unresolvedMassLines).toEqual([
      { ingredientId: "kapsel", lineIndex: 1, reason: "missing_canonical_mass" },
    ]);
    // Telt stk-linje uten kanonisk masse kan ikke begrenses ovenfra.
    expect(r.unresolvedMassLines[0]?.upperBoundGrams).toBeUndefined();
    expect(r.totalResolvedMassGrams).toBeCloseTo(100, 6);
  });
});

describe("unresolvedLineUpperBoundGrams", () => {
  it("kanonisk gram: eksakt mengde", () => {
    expect(unresolvedLineUpperBoundGrams(makeLine("x", "g", 12))).toBe(12);
  });

  it("kanonisk ml: volum × maks tetthet (konservativt tak)", () => {
    expect(unresolvedLineUpperBoundGrams(makeLine("x", "ml", 5))).toBeCloseTo(
      5 * MAX_PLAUSIBLE_FOOD_DENSITY_G_PER_ML,
      6,
    );
  });

  it("telt enhet uten kanonisk mengde: ikke begrensbar (undefined)", () => {
    const countLine: RecipeIngredient = {
      ingredientId: "x",
      displayQuantity: 2,
      displayUnit: "stk",
      optional: false,
    };
    expect(unresolvedLineUpperBoundGrams(countLine)).toBeUndefined();
  });
});

describe("masse for linjer med intervall (#616)", () => {
  it.each([
    // «1–2 tablespoons olive oil»: 2 × 15 ml × 90 g/dl = 27 g.
    [
      "olivenolje",
      { ...makeLine("olje", "ml", 30), displayQuantity: 2, displayUnit: "ss" as const },
      makeIngredient("olje", 0.9),
      1,
      27,
    ],
    // «2–3 ripe tomatoes»: 3 × 95 g = 285 g.
    [
      "tomat",
      { ingredientId: "tomat", displayQuantity: 3, displayUnit: "stk" as const, optional: false },
      makeIngredient("tomat", undefined, 95),
      2,
      285,
    ],
  ])("%s regnes av høyeste verdi, uansett nedre", (_name, line, ingredient, minimum, grams) => {
    const result = resolveIngredientMassGrams({ ...line, displayQuantityMin: minimum }, ingredient);
    expect(result.ok && result.grams).toBeCloseTo(grams, 6);
  });
});
