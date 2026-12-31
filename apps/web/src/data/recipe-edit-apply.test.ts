import { describe, expect, it } from "vitest";
import { measuredFormOf, RecipeIngredient } from "@etisk-mat/domain";
import {
  buildAddedIngredientLine,
  buildEditedIngredientLine,
  buildOverrideIngredients,
  isUnitUsableForLine,
  isUnitUsableForNewLine,
  resolvableUnitsForLine,
  resolvableUnitsForNewLine,
  type AddedIngredientLine,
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
    // En vekt med avgjort spiselig andel kan ikke byttes til volum: avgjørelsen gjelder gram (#868).
    const decided = { ...gLine("x", 100), edibleWeight: { fraction: 0.74 } } as RecipeIngredient;
    expect(isUnitUsableForLine("ml", { densityGramPerMl: 1 }, decided)).toBe(false);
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

  it("bruker kildens vekt for store stykker når notatet sier det (#918)", () => {
    const facts = { gramPerPiece: 55, gramPerPieceBySize: { liten: 30, stor: 100 } };
    const potatoes = bareStkLine("ing-potet", 2);
    const edited = (note?: string) =>
      buildEditedIngredientLine(potatoes, { displayQuantity: 3, displayUnit: "stk", note }, facts);
    expect(edited("store").canonicalQuantity).toBe(300);
    expect(edited().canonicalQuantity).toBe(165);
  });

  it("skalerer eksisterende eksplisitt masse proporsjonalt ved stk-endring", () => {
    // feddLine: 2 fedd = 6 g (3 g/fedd implisitt). Uten gramPerCountedUnit-fakta skalerer vi massen.
    const line = buildEditedIngredientLine(feddLine("hvitlok", 2, 6), {
      displayQuantity: 4,
      displayUnit: "stk",
    });
    expect(line.canonicalQuantity).toBe(12); // 6 × (4/2)
  });

  it("beholder intervallet ved ren enhetsomregning, men ikke ved ny mengde (#616)", () => {
    const oil = {
      ingredientId: "ing-olje",
      displayQuantity: 2,
      displayQuantityMin: 1,
      displayUnit: "ss",
      canonicalQuantity: 30,
      canonicalUnit: "ml",
    } as RecipeIngredient;
    const minimum = (displayQuantity: number, displayUnit: "ss" | "ml" | "g" | "ts") =>
      buildEditedIngredientLine(oil, { displayQuantity, displayUnit }, { densityGramPerMl: 0.9 })
        .displayQuantityMin;
    expect(minimum(2, "ss")).toBe(1);
    expect(minimum(30, "ml")).toBe(15);
    expect(minimum(6, "ts")).toBe(3);
    // 30 ml × 0,9 g/ml = 27 g, og halvparten er 13,5 g.
    expect(minimum(27, "g")).toBe(13.5);
    expect(minimum(3, "ss")).toBeUndefined();
    expect(minimum(30, "g")).toBeUndefined();
  });

  it("beholder intervallet når en variant regnes om med sin egen tetthet", () => {
    const macaroni = RecipeIngredient.parse({
      ingredientId: "ing-pasta",
      displayQuantity: 200,
      displayQuantityMin: 100,
      displayUnit: "ml",
      canonicalQuantity: 200,
      canonicalUnit: "ml",
      note: "makaroni",
    });
    const variantWeights = [{ name: "makaroni", words: ["makaroni"], densityGramPerMl: 0.39 }];
    const facts = { densityGramPerMl: 0.35, variantWeights };
    const minimum = (displayQuantity: number) =>
      buildEditedIngredientLine(macaroni, { displayQuantity, displayUnit: "g" }, facts)
        .displayQuantityMin;
    // 200 ml × 0,39 g/ml = 78 g. Med tettheten til annen pasta ville det vært 70 g.
    expect(minimum(78)).toBe(39);
    expect(minimum(70)).toBeUndefined();
  });

  it("en ny vekt er fortsatt med bein, men ikke antall med kjent stykkvekt (#868)", () => {
    const edibleWeight = { fraction: 0.74, foodId: "03.332" };
    const original = RecipeIngredient.parse({
      ingredientId: "ing-kylling",
      displayQuantity: 1350,
      displayUnit: "g",
      canonicalQuantity: 1350,
      canonicalUnit: "g",
      edibleWeight,
    });
    expect(
      buildEditedIngredientLine(original, { displayQuantity: 1000, displayUnit: "g" }).edibleWeight,
    ).toEqual(edibleWeight);
    const pieces = { displayQuantity: 1, displayUnit: "stk" as const };
    expect(
      buildEditedIngredientLine(original, pieces, { gramPerPiece: 900 }).edibleWeight,
    ).toBeUndefined();
  });

  it("en ny mengde ris er fortsatt målt kokt eller tørr (#932)", () => {
    const edited = (source: string) => {
      const rice = { ...gLine("ing-ris", 200), condition: "kokt", sourceLines: [source] };
      const quantity = { displayQuantity: 250, displayUnit: "g" as const };
      return measuredFormOf(buildEditedIngredientLine(rice as RecipeIngredient, quantity));
    };
    expect(edited("200 g rice, cooked")).toBe("dry");
    expect(edited("200 g cooked rice")).toBe("cooked");
    expect(edited("200 g day-old rice")).toBe("unknown");
  });

  it("en ny mengde mel er fortsatt panering (#869)", () => {
    const flour = { ...gLine("ing-mel", 200), coating: { role: "flour" } } as RecipeIngredient;
    const edited = buildEditedIngredientLine(flour, { displayQuantity: 100, displayUnit: "g" });
    expect(edited).toMatchObject({ canonicalQuantity: 100, coating: { role: "flour" } });
  });

  it("bevarer ikke-mengde-felt (pynt/form)", () => {
    const original = {
      ...gLine("ing-x", 50),
      isGarnish: true,
      form: "finhakket",
    } as RecipeIngredient;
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

  it("legger nye linjer til på SLUTTEN, etter de gjenværende (bevarer posisjoner)", () => {
    const additions: AddedIngredientLine[] = [
      { ingredientId: "ing-ny", displayQuantity: 30, displayUnit: "g" },
    ];
    const result = buildOverrideIngredients(original, new Map(), new Map(), additions);
    expect(result.map((l) => l.ingredientId)).toEqual(["ing-a", "ing-b", "ing-c", "ing-ny"]);
    expect(result[3]?.canonicalQuantity).toBe(30);
  });
});

describe("isUnitUsableForNewLine (slice 4b: ingen original å skalere)", () => {
  it("g er alltid oppløsbar", () => {
    expect(isUnitUsableForNewLine("g", {})).toBe(true);
  });

  it("ml/ts/ss krever tetthet", () => {
    expect(isUnitUsableForNewLine("ml", {})).toBe(false);
    expect(isUnitUsableForNewLine("ts", { densityGramPerMl: 0.6 })).toBe(true);
  });

  it("stk hel vare krever standardvekt (ingen fallback til eksplisitt masse for en ny linje)", () => {
    expect(isUnitUsableForNewLine("stk", {})).toBe(false);
    expect(isUnitUsableForNewLine("stk", { gramPerPiece: 60 })).toBe(true);
  });

  it("stk delenhet krever delenhet-vekt", () => {
    expect(isUnitUsableForNewLine("stk", {}, "fedd")).toBe(false);
    expect(isUnitUsableForNewLine("stk", { gramPerCountedUnit: { fedd: 3 } }, "fedd")).toBe(true);
  });
});

describe("resolvableUnitsForNewLine", () => {
  it("uten fakta: kun g (stk krever standardvekt, som mangler)", () => {
    expect(resolvableUnitsForNewLine({})).toEqual(["g"]);
  });

  it("med tetthet + standardvekt: alle hele enheter", () => {
    expect(resolvableUnitsForNewLine({ densityGramPerMl: 1, gramPerPiece: 50 })).toEqual([
      "g",
      "ml",
      "ts",
      "ss",
      "stk",
    ]);
  });
});

describe("buildAddedIngredientLine", () => {
  it("g: kanonisk = visningsmengde", () => {
    const line = buildAddedIngredientLine({
      ingredientId: "ing-ny",
      displayQuantity: 40,
      displayUnit: "g",
    });
    expect(line.displayQuantity).toBe(40);
    expect(line.canonicalQuantity).toBe(40);
    expect(line.canonicalUnit).toBe("g");
  });

  it("ts → ml (× 5) via displayToCanonical", () => {
    const line = buildAddedIngredientLine({
      ingredientId: "ing-ny",
      displayQuantity: 2,
      displayUnit: "ts",
    });
    expect(line.canonicalQuantity).toBe(10);
    expect(line.canonicalUnit).toBe("ml");
  });

  it("stk med standardvekt → kanonisk gram", () => {
    const line = buildAddedIngredientLine(
      { ingredientId: "ing-egg", displayQuantity: 3, displayUnit: "stk" },
      { gramPerPiece: 60 },
    );
    expect(line.canonicalQuantity).toBe(180);
    expect(line.canonicalUnit).toBe("g");
  });

  it("delenhet: beholder countedUnit og bruker delenhet-vekt (ADR 0099)", () => {
    const line = buildAddedIngredientLine(
      { ingredientId: "hvitlok", displayQuantity: 2, displayUnit: "stk", countedUnit: "fedd" },
      { gramPerCountedUnit: { fedd: 3 }, gramPerPiece: 45 },
    );
    expect(line.countedUnit).toBe("fedd");
    expect(line.canonicalQuantity).toBe(6); // 2 × 3 g/fedd, IKKE hel-vare-vekt
  });

  it("bevarer et valgfritt notat", () => {
    const line = buildAddedIngredientLine({
      ingredientId: "ing-ny",
      displayQuantity: 1,
      displayUnit: "g",
      note: "finhakket",
    });
    expect(line.note).toBe("finhakket");
  });
});
