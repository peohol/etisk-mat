import {
  gramPerPieceFor,
  type Ingredient,
  lineGrams,
  RecipeIngredient,
  weightFactsOfLine,
} from "@etisk-mat/domain";
import { resolveIngredientMassGrams } from "@etisk-mat/scoring";
import { describe, expect, it } from "vitest";
import {
  reserveMassFactsFor,
  reserveWeightNotes,
  resolveIngredientMassFacts,
  matvaretabellenImport,
  withReserveWeights,
  withStoredAndReserveWeights,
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

  it.each([
    ["ing-mvt-tomat", 182],
    ["ing-mvt-paprika", 164],
    ["ing-mvt-paprika-gronn", 164],
    ["ing-mvt-squash", 323],
    ["ing-mvt-banan", 136],
    ["ing-mvt-hodekal", 1248],
    ["ing-mvt-sjampinjong", 23],
    // USDAs store gulrot og løk er lettere enn de norske uten størrelse, og store egg er 50 g.
    ["ing-mvt-gulrot", 80],
    ["ing-mvt-lok", 160],
    ["ing-mvt-egg", 55],
  ])("veier store stykker tyngre enn vanlige, eller likt: %s", (id, large) => {
    expect(pieces(id, 2, "store", "2 large ones")).toBe(2 * large);
  });

  it("leser størrelsen på et helt hode", () => {
    expect(pieces("ing-mvt-hodekal", 1, "", "1 small head of cabbage")).toBe(714);
    expect(pieces("ing-mvt-hodekal", 1, "", "1 large head cabbage, shredded")).toBe(1248);
  });

  it("bruker USDAs vekt for saften av en lime foran lånet fra sitronsaft", () => {
    const lime = { canonicalName: "Limesaft" };
    const borrowed = { gramPerPiece: 33 };
    // USDA 168156: «lime yields» 44 g. Saften av ½ lime er 22 g.
    expect(withStoredAndReserveWeights(lime, borrowed)).toMatchObject({ gramPerPiece: 44 });
    expect(
      lineGrams(
        { displayQuantity: 0.5, displayUnit: "stk", countedUnit: null },
        { gramPerPiece: 44 },
      ),
    ).toBe(22);
    // En vare uten egen reserve beholder lånet, og en egen vekt går alltid foran.
    expect(withStoredAndReserveWeights({ canonicalName: "Appelsinsaft" }, borrowed)).toMatchObject(
      borrowed,
    );
    expect(withStoredAndReserveWeights({ ...lime, gramPerPiece: 40 }, borrowed).gramPerPiece).toBe(
      40,
    );
    const facts = resolveIngredientMassFacts(
      "ing-limesaft",
      "Limesaft",
      "2027-01-01T00:00:00.000Z",
    )!;
    expect(facts.gramPerPiece).toBe(44);
    expect(facts.evidence.at(-1)).toMatchObject({
      confidence: 0.7,
      source: { sourceRecordId: "src-usda-fooddata-central" },
    });
  });

  it("kontrollerer størrelsene mot vekten fra den lagrede raden", () => {
    const facts = withStoredAndReserveWeights({ canonicalName: "Banan" }, { gramPerPiece: 140 });
    expect(facts).toMatchObject({ gramPerPiece: 140, gramPerPieceBySize: { liten: 101 } });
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

  it("veier melasse, teriyakisaus, allehånde og mynte etter USDAs volummål", () => {
    const weigh = (name: string, ml: number) =>
      grams(
        withReserveWeights(name, { ...corpus("ing-mvt-gulrot"), densityGramPerMl: undefined }),
        { displayQuantity: ml, displayUnit: "ml", canonicalQuantity: ml, canonicalUnit: "ml" },
      );
    // 50 ml ÷ 236,588 ml × 337 g = 71,2 g. 15 ml ÷ 236,588 ml × 288 g = 18,3 g.
    expect(weigh("Melasse", 50)).toBeCloseTo(71.2, 1);
    expect(weigh("Teriyakisaus", 15)).toBeCloseTo(18.3, 1);
    // 5 ml ÷ 4,929 ml × 1,9 g = 1,93 g
    expect(weigh("Allehånde", 5)).toBeCloseTo(1.93, 2);
    // 2 tbsp = 3,2 g. 15 ml ÷ (2 × 14,787 ml) × 3,2 g = 1,62 g
    expect(weigh("Mynte", 15)).toBeCloseTo(1.62, 2);
    // Den store piloten (#696). 30 ml ÷ 236,588 ml × 275 g = 34,9 g.
    expect(weigh("Worcestersaus", 30)).toBeCloseTo(34.9, 1);
    // 237 ml ÷ 236,588 ml × 233 g = 233,4 g, og × 240 g = 240,4 g.
    expect(weigh("Fiskekraft", 237)).toBeCloseTo(233.4, 1);
    expect(weigh("Kyllingkraft", 237)).toBeCloseTo(240.4, 1);
    // 6 fl oz = 177,441 ml. 30 ml ÷ 177,441 ml × 211 g = 35,7 g.
    expect(weigh("Eplejuicekonsentrat", 30)).toBeCloseTo(35.7, 1);
    // 30 ml ÷ 14,787 ml × 5 g = 10,1 g.
    expect(weigh("Tørket løk", 30)).toBeCloseTo(10.1, 1);
  });

  it("regner hakket squash fra 124 g per cup, ikke fra agurk", () => {
    // 711 ml ÷ 236,588 ml × 124 g = 372,7 g
    const squash = { displayQuantity: 711, displayUnit: "ml", canonicalQuantity: 711 };
    expect(grams(corpus("ing-mvt-squash"), { ...squash, canonicalUnit: "ml" })).toBeCloseTo(
      372.7,
      0,
    );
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
    const own = {
      densityGramPerMl: 0.6,
      gramPerPiece: 100,
      gramPerPieceBySize: { liten: 40, stor: 130 },
    };
    expect(withReserveWeights("Løk", own)).toBe(own);
    expect(withReserveWeights("Tomat", own)).toBe(own);
    const light: Pick<Ingredient, "gramPerPiece" | "gramPerPieceBySize"> = { gramPerPiece: 60 };
    // Mot en vanlig løk på 60 g passer USDAs store (150 g), men ikke den lille (70 g).
    expect(withReserveWeights("Løk", light).gramPerPieceBySize).toEqual({ stor: 150 });
    const unknown = { gramPerPiece: 60 };
    expect(withReserveWeights("Purreløk", unknown)).toBe(unknown);
  });

  it("gir samme svar når den kalles flere ganger", () => {
    const once = withReserveWeights("Potet", { gramPerPiece: 55 });
    expect(withReserveWeights("Potet", once)).toBe(once);
  });

  it("gir smelteost vekten av en ferdig skåret skive, men bytter ikke ut en egen", () => {
    // Tre skiver på 3/4 ounce: 3 × 21 g.
    const facts = resolveIngredientMassFacts(
      "ing-smelteost",
      "Smelteost",
      "2027-01-02T00:00:00.000Z",
    )!;
    expect(3 * facts.gramPerCountedUnit!.skive!).toBe(63);
    const provenance = facts.attributeProvenance.find(
      ({ attribute }) => attribute === "gramPerCountedUnit.skive",
    );
    expect(provenance).toMatchObject({ value: 21, valueUnit: "g/skive" });
    expect(facts.evidence.at(-1)!.source.notes).toContain("171290");
    expect(withReserveWeights("Smelteost", { gramPerCountedUnit: { skive: 17, bit: 5 } })).toEqual({
      gramPerCountedUnit: { skive: 17, bit: 5 },
    });
    expect(withReserveWeights("Smelteost", { gramPerCountedUnit: { bit: 5 } })).toEqual({
      gramPerCountedUnit: { bit: 5, skive: 21 },
    });
  });

  it("gir kikertmel vekten av et volum", () => {
    // USDA: 1 cup (236,588 ml) = 92 g, altså 0,3889 g per ml. Oppskriftens 237 ml blir 92 g.
    const facts = resolveIngredientMassFacts(
      "ing-mvt-kikertmel",
      "Kikertmel",
      "2027-01-02T00:00:00.000Z",
    )!;
    expect(facts.densityGramPerMl).toBe(0.3889);
    expect(Math.round(237 * facts.densityGramPerMl!)).toBe(92);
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
    expect(reserveMassFactsFor("Løk", "ing-x")).toEqual([]);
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
