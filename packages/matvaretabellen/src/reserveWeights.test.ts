import {
  gramPerPieceFor,
  type Ingredient,
  RecipeIngredient,
  weightFactsOfLine,
} from "@etisk-mat/domain";
import { resolveIngredientMassGrams } from "@etisk-mat/scoring";
import { describe, expect, it } from "vitest";
import {
  reserveDensityFor,
  reserveWeightNotes,
  resolveIngredientMassFacts,
  matvaretabellenImport,
  withReserveWeights,
} from "./index";
import { buildUsdaWeights } from "./usda/importUsda";
import { UsdaWeightDataset, usdaMeasure, usdaWeights } from "./usda/usdaWeights";

/* Fasit: USDA SR Legacy (april 2018), food_portion.csv, lest direkte i filen 31.12.2026. */
const corpus = (id: string): Ingredient =>
  matvaretabellenImport.ingredients.find((item) => item.id === id)!;

const grams = (ingredient: Ingredient, line: Record<string, unknown>) =>
  resolveIngredientMassGrams(
    RecipeIngredient.parse({ ingredientId: ingredient.id, ...line }),
    ingredient,
  ).grams;
const pieces = (ingredientId: string, displayQuantity: number, note: string, source: string) =>
  grams(corpus(ingredientId), {
    displayQuantity,
    displayUnit: "stk",
    ...(note ? { note } : {}),
    sourceLines: [source],
  });

describe("vekter fra USDA når Matvaretabellen mangler dem", () => {
  it("bruker USDAs vekt for små løk og agurker", () => {
    expect(pieces("ing-mvt-lok", 1, "liten", "1 small onion")).toBe(70);
    expect(pieces("ing-mvt-agurk", 2, "små", "2 small cucumbers, diced")).toBe(316);
  });

  it.each([
    ["ing-mvt-gulrot", 50, 80],
    ["ing-mvt-paprika", 74, 145],
    ["ing-mvt-paprika-gronn", 74, 145],
    ["ing-mvt-squash", 118, 285],
    ["ing-mvt-banan", 101, 120],
    ["ing-mvt-hodekal", 714, 1150],
    ["ing-mvt-sjampinjong", 10, 18],
  ])("veier små stykker lettere enn vanlige: %s", (id, small, usual) => {
    expect(pieces(id, 2, "små", "2 small ones")).toBe(2 * small);
    expect(pieces(id, 2, "", "2 whole ones")).toBe(2 * usual);
  });

  it("gir liten rødløk samme vekt som liten løk", () => {
    const facts = withReserveWeights("Rødløk", { gramPerPiece: 160 });
    expect(gramPerPieceFor({ note: "liten" }, facts)).toBe(70);
  });

  it("lar vanlige og store stykker ha Matvaretabellens vekt", () => {
    expect(pieces("ing-mvt-lok", 1, "", "1 onion")).toBe(160);
    expect(pieces("ing-mvt-lok", 1, "stor", "1 large onion")).toBe(160);
    expect(pieces("ing-mvt-potet", 3, "", "3 potatoes, chopped")).toBe(165);
    expect(pieces("ing-mvt-potet", 2, "store", "2 large potatoes")).toBe(200);
    expect(pieces("ing-mvt-potet", 2, "små", "2 small potatoes")).toBe(60);
  });

  it("veier bakepoteter som bakepoteter", () => {
    expect(pieces("ing-mvt-potet", 2, "store bakepoteter", "2 large baking potatoes")).toBe(738);
    expect(pieces("ing-mvt-potet", 2, "bakepoteter", "2 baking potatoes")).toBe(426);
    expect(pieces("ing-mvt-potet", 1, "", "1 small baking potato")).toBe(170);
  });

  it("vet hvilke varer USDA har veid med skallet", () => {
    const variant = (name: string) =>
      withReserveWeights(name, { ...corpus("ing-mvt-gulrot"), variantWeights: undefined })
        .variantWeights?.[0];
    expect(variant("Potet")).toMatchObject({ name: "bakepotet", eatenWithPeel: true });
    expect(variant("Pasta")).toMatchObject({ name: "makaroni" });
    expect(variant("Pasta")).not.toHaveProperty("eatenWithPeel");
  });

  it("regner hakket tomat fra 180 g per cup", () => {
    // 473 ml ÷ 236,588 ml × 180 g = 359,9 g
    const tomat = { displayQuantity: 473, displayUnit: "ml", canonicalQuantity: 473 };
    expect(grams(corpus("ing-mvt-tomat"), { ...tomat, canonicalUnit: "ml" })).toBeCloseTo(359.9, 0);
  });

  it("regner makaroni fra FAO og annen pasta som før", () => {
    const pasta = withReserveWeights("Pasta", {
      ...corpus("ing-mvt-potet"),
      variantWeights: undefined,
      densityGramPerMl: 0.35,
    });
    const line = { displayQuantity: 237, displayUnit: "ml", canonicalQuantity: 237 };
    const inMl = { ...line, canonicalUnit: "ml" };
    expect(grams(pasta, { ...inMl, note: "albuemakaroni" })).toBeCloseTo(92.4, 1);
    expect(grams(pasta, { ...inMl, sourceLines: ["1 cup penne"] })).toBeCloseTo(82.95, 2);
  });

  it("endrer aldri en vekt ingrediensen har, og godtar ikke en liten vare som er tyngre enn en vanlig", () => {
    const own = { densityGramPerMl: 0.6, gramPerPiece: 100, gramPerPieceBySize: { liten: 40 } };
    expect(withReserveWeights("Løk", own)).toBe(own);
    expect(withReserveWeights("Tomat", own)).toBe(own);
    const light = { gramPerPiece: 60 };
    expect(withReserveWeights("Løk", light)).toBe(light);
    const unknown = { gramPerPiece: 60 };
    expect(withReserveWeights("Purreløk", unknown)).toBe(unknown);
  });

  it("gir samme svar når den kalles flere ganger", () => {
    const once = withReserveWeights("Potet", { gramPerPiece: 55 });
    expect(withReserveWeights("Potet", once)).toBe(once);
  });

  it("har kilde med rad, utgave og lavere sikkerhet enn norske tall", () => {
    const facts = resolveIngredientMassFacts("ing-x", "Tomat", "2026-12-31T00:00:00.000Z")!;
    const provenance = facts.attributeProvenance.find((p) => p.attribute === "densityGramPerMl")!;
    const evidence = facts.evidence.find(({ id }) => provenance.evidenceIds.includes(id))!;
    expect(facts.densityGramPerMl).toBe(0.7608);
    expect(evidence.confidence).toBe(0.7);
    expect(evidence.source).toMatchObject({
      sourceRecordId: "src-usda-fooddata-central",
      sourceVersion: "SR Legacy, april 2018",
    });
    expect(evidence.source.notes).toContain("170457");
    expect(reserveDensityFor("Løk", "ing-x")).toBeUndefined();
  });

  it("forklarer tallene leseren ser på ingrediensen", () => {
    expect(reserveWeightNotes("Løk", corpus("ing-mvt-lok"))).toMatchObject([
      { label: "1 liten", value: "70 g (anslått)", sourceTitle: "USDA FoodData Central" },
    ]);
    expect(
      reserveWeightNotes("Potet", corpus("ing-mvt-potet")).map(({ label, value }) => [
        label,
        value,
      ]),
    ).toEqual([
      ["1 bakepotet", "213 g (anslått)"],
      ["1 stor bakepotet", "369 g (anslått)"],
    ]);
    expect(reserveWeightNotes("Nepe", corpus("ing-mvt-nepe"))).toEqual([]);
  });
});

describe("varianter av en ingrediens", () => {
  const facts = {
    gramPerPiece: 55,
    gramPerPieceBySize: { liten: 30, stor: 100 },
    variantWeights: [
      { name: "bakepotet", words: ["bakepotet", "baking potatoes"], gramPerPiece: 213 },
      { name: "nypotet", words: ["nypotet"], gramPerPiece: 40 },
    ],
  };

  it("bruker aldri den vanlige varens størrelser på en variant", () => {
    expect(gramPerPieceFor({ note: "stor bakepotet" }, facts)).toBe(213);
  });

  it("krever hele ordet, og velger ikke når oppskriften nevner to", () => {
    expect(weightFactsOfLine({ note: "bakepotetmel" }, facts)).toBe(facts);
    expect(weightFactsOfLine({ note: "bakepotet eller nypotet" }, facts)).toBe(facts);
    expect(weightFactsOfLine({}, facts)).toBe(facts);
  });
});

describe("filen med USDAs vekter", () => {
  it("avviser en fil som er endret for hånd", () => {
    const changed = structuredClone(usdaWeights);
    changed.foods[0]!.measures[0]!.grams += 1;
    expect(UsdaWeightDataset.safeParse(changed).success).toBe(false);
  });

  it("kaster ved ukjent mål", () => {
    expect(() => usdaMeasure("170000", "tiny")).toThrow("tiny");
  });

  it("leser målene fra USDAs filer, og stopper når matvaren mangler", () => {
    const files = {
      "food.csv": '"fdc_id","description"\n"1","Onions, raw"\n',
      "food_portion.csv":
        '"id","fdc_id","amount","modifier","gram_weight"\n"9","1","10","rings","60"\n"8","2","1","x","5"\n',
    };
    const meta = { sourceFile: "x.zip", retrievedAt: "2026-12-31T00:00:00.000Z" };
    expect(UsdaWeightDataset.parse(buildUsdaWeights(files, ["1"], meta)).foods).toEqual([
      {
        fdcId: "1",
        description: "Onions, raw",
        measures: [{ amount: 10, measure: "rings", grams: 60 }],
      },
    ]);
    expect(() => buildUsdaWeights(files, ["3"], meta)).toThrow("3");
  });
});
