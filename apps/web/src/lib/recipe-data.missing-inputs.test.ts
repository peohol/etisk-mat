import { describe, expect, it } from "vitest";
import { Recipe, type Ingredient, type RecipeIngredient } from "@etisk-mat/domain";
import {
  matvaretabellenImport,
  matvaretabellenTestSnapshot,
  nutritionSnapshotData,
} from "@etisk-mat/matvaretabellen";
import { SEED_PRICE_EXPANSION, type PriceAdjustment } from "@etisk-mat/public-data";
import {
  isEnvironmentNotApplicable,
  pipelineEnvironmentEvidenceByIngredientId,
} from "@etisk-mat/impact";
import { findPricePerGram, hasClimateValue } from "@etisk-mat/scoring";
import { loadFallbackRecipes } from "@/data/pipeline-corpus";
import { loadPipelineReference } from "@/data/published-recipes";
import { expandBorrowsFor, SEED_BORROW_EXPANSION } from "@/data/ingredient-data-borrow";
import { pipelineRecipeView, recipeUnresolvedWeightLines } from "@/lib/recipe-data";

/**
 * Manglende forutsetninger gir «mangler» eller delsum med forbehold, aldri et tall (issue #603,
 * AGENTS.md «Ærlig datastatus»). Kjører appens vanlige oppskriftsberegning (`pipelineRecipeView`).
 * Ingrediensene velges fra kildedataene (ikke fra appens resultat), så testen ikke avhenger av at
 * en bestemt ingrediens fortsatt mangler data.
 */

const ingredients: Ingredient[] = matvaretabellenImport.ingredients.map((ingredient) =>
  SEED_BORROW_EXPANSION.applyBorrowedDensity(ingredient),
);
const adminEvidence = loadPipelineReference().adminEvidence;

function hasPrice(id: string): boolean {
  const evidence = [
    ...(SEED_PRICE_EXPANSION.evidenceByIngredientId.get(id) ?? []),
    ...adminEvidence.filter((ev) => ev.subjectId === id),
  ];
  return findPricePerGram(evidence, id) !== undefined;
}

function pick(description: string, predicate: (ingredient: Ingredient) => boolean): Ingredient {
  const found = ingredients.find(predicate);
  if (found === undefined) throw new Error(`Fant ingen ingrediens som ${description}.`);
  return found;
}

const withoutDensity = pick("mangler tetthet", (i) => i.densityGramPerMl === undefined);
const withoutPieceWeight = pick(
  "mangler stk-vekt",
  (i) => i.gramPerPiece === undefined && i.gramPerCountedUnit === undefined,
);
const withoutPrice = pick("mangler pris", (i) => !hasPrice(i.id));
const withPrice = pick("har pris", (i) => hasPrice(i.id));

const pricedIngredient = pick("har pris fra Kassalapp", (i) =>
  SEED_PRICE_EXPANSION.observationByIngredientId.has(i.id),
);

const base = loadFallbackRecipes().find((recipe) => recipe.slug === "tzatziki")!;

function viewWith(lines: RecipeIngredient[]) {
  return pipelineRecipeView(Recipe.parse({ ...base, ingredients: lines }));
}

const grams = (ingredientId: string, quantity: number): RecipeIngredient => ({
  ingredientId,
  displayQuantity: quantity,
  displayUnit: "g",
  canonicalQuantity: quantity,
  canonicalUnit: "g",
  optional: false,
});

describe("manglende forutsetninger gir «mangler», ikke et tall", () => {
  it("volumlinje uten tetthet: ingen gram eller bidrag, og næring/klima er delsum", () => {
    const view = viewWith([
      grams(withPrice.id, 100),
      {
        ingredientId: withoutDensity.id,
        displayQuantity: 2,
        displayUnit: "ss",
        canonicalQuantity: 30,
        canonicalUnit: "ml",
        optional: false,
      },
    ]);
    const line = view.ingredientContributions[1]!;
    expect(line.grams).toBeUndefined();
    expect(line.nutrients).toEqual({});
    expect(line.environment).toEqual({});
    expect(line.priceCentralNok).toBeUndefined();
    expect(view.nutritionComplete).toBe(false);
    expect(view.environmentComplete).toBe(false);
    expect(view.priceComplete).not.toBe(true);
  });

  it("dijonsennep: 1 ts veier 5 g, og næring lånes ikke (#718)", () => {
    const view = viewWith([
      {
        ingredientId: "ing-dijonsennep",
        displayQuantity: 1,
        displayUnit: "ts",
        canonicalQuantity: 5,
        canonicalUnit: "ml",
        optional: false,
      },
    ]);
    // Fasit: Matvaretabellen 12.008 «Sennep», 1 dl = 100 g.
    expect(view.ingredientContributions[0]!.grams).toBeCloseTo(5, 5);
    expect(view.ingredientContributions[0]!.nutrients).toEqual({});
    expect(view.weightStandIns).toEqual([{ name: "Dijonsennep", from: "Sennep" }]);
  });

  it("en lånt vekt merkes i oppskriften bare når linjen bygger på den (#723)", () => {
    // Matvaretabellen 06.042 «Løk, gul, norsk, rå»: 1 dl = 55 g. Hvitløk har egen vekt per stykk.
    const onion = matvaretabellenTestSnapshot.rows.find((row) => row.raw.foodId === "06.042")!;
    const id = "00000000-0000-4000-8000-000000000723";
    const loan = nutritionSnapshotData({
      id,
      ingredientId: "ing-mvt-hvitlok",
      ingredientName: "Hvitløk",
      foodId: "06.042",
      row: onion,
      lookupKey: "mvt:06.042",
      rationale: "Test.",
      nutritionMatch: "proxy",
      usedFor: "volume_weight",
    });
    const expansion = expandBorrowsFor([], [{ id, ingredientId: "ing-mvt-hvitlok", ...loan }]);
    const garlic = (line: Partial<RecipeIngredient>) =>
      pipelineRecipeView(
        Recipe.parse({ ...base, ingredients: [{ ingredientId: "ing-mvt-hvitlok", ...line }] }),
        expansion,
      );
    const byVolume = garlic({
      displayQuantity: 1.5,
      displayUnit: "ts",
      canonicalQuantity: 7.5,
      canonicalUnit: "ml",
    });
    expect(byVolume.ingredientContributions[0]!.grams).toBeCloseTo(4.125, 6);
    expect(byVolume.weightStandIns).toEqual([{ name: "Hvitløk", from: "Løk, gul, norsk, rå" }]);
    expect(garlic({ displayQuantity: 1, displayUnit: "stk" }).weightStandIns).toEqual([]);
    expect(garlic(grams("ing-mvt-hvitlok", 10)).weightStandIns).toEqual([]);
  });

  it("stk-linje uten kildebelagt vekt: ingen gram, og tallene er delsum", () => {
    const view = viewWith([
      grams(withPrice.id, 100),
      {
        ingredientId: withoutPieceWeight.id,
        displayQuantity: 1,
        displayUnit: "stk",
        optional: false,
      },
    ]);
    expect(view.ingredientContributions[1]!.grams).toBeUndefined();
    expect(view.nutritionComplete).toBe(false);
    expect(view.environmentComplete).toBe(false);
    expect(
      recipeUnresolvedWeightLines(
        Recipe.parse({
          ...base,
          ingredients: [
            grams(withPrice.id, 100),
            {
              ingredientId: withoutPieceWeight.id,
              displayQuantity: 1,
              displayUnit: "stk",
              optional: false,
            },
          ],
        }),
      ).map((line) => line.linePosition),
    ).toEqual([1]);
    // Leseren får vite hvilken ingrediens vurderingene er uten (#582).
    expect(view.weightMissingIngredients).toEqual([withoutPieceWeight.canonicalName]);
    expect(viewWith([grams(withPrice.id, 100)]).weightMissingIngredients).toEqual([]);
  });

  it("ingrediens uten klimatall: klimatallet er et minstemål, og det står hva det er uten (#750)", () => {
    const hasClimate = (id: string) =>
      hasClimateValue([...(pipelineEnvironmentEvidenceByIngredientId.get(id) ?? [])], id);
    const withClimate = pick("har klimatall", (i) => hasClimate(i.id));
    const withoutClimate = pick(
      "mangler klimatall",
      (i) => !hasClimate(i.id) && !isEnvironmentNotApplicable(i.canonicalName),
    );
    const complete = viewWith([grams(withClimate.id, 100)]);
    const partial = viewWith([grams(withClimate.id, 100), grams(withoutClimate.id, 100)]);
    const climate = (view: typeof partial) =>
      view.environmentRows?.find((row) => row.unit === "kg_co2e")?.amountPerServing;
    expect(complete.climateMissingIngredients).toEqual([]);
    expect(partial.climateMissingIngredients).toEqual([withoutClimate.canonicalName]);
    expect(partial.environmentComplete).toBe(false);
    expect(climate(partial)).toBe(climate(complete));
  });

  it("ingrediens uten pris i en liten del av retten: kr per porsjon er en delsum, linjen har ingen kostnad (ikke 0)", () => {
    // 95 % av massen har pris (over dekningsgaten på 90 %, ADR 20261214-0rc7).
    const view = viewWith([grams(withPrice.id, 950), grams(withoutPrice.id, 50)]);
    expect(view.pricePerServingNok).toBeGreaterThan(0);
    expect(view.priceComplete).toBe(false);
    expect(view.priceMissingIngredients).toEqual([withoutPrice.canonicalName]);
    expect(view.ingredientContributions[1]!.priceCentralNok).toBeUndefined();
    expect(view.priceBreakdown?.map((l) => l.ingredientId)).toEqual([withPrice.id]);
  });

  it("ingrediens uten pris i mye av retten: kr per porsjon mangler, men det står hva som mangler", () => {
    // Bare halve massen har pris: under dekningsgaten, så ingen delsum vises (#621).
    const view = viewWith([grams(withPrice.id, 100), grams(withoutPrice.id, 100)]);
    expect(view.pricePerServingNok).toBeUndefined();
    expect(view.priceComplete).toBeUndefined();
    expect(view.priceMissingIngredients).toEqual([withoutPrice.canonicalName]);
    // Linjen med pris har fortsatt sitt bidrag; linjen uten har ingen kostnad (ikke 0).
    expect(view.ingredientContributions[0]!.priceCentralNok).toBeGreaterThan(0);
    expect(view.ingredientContributions[1]!.priceCentralNok).toBeUndefined();
  });

  it("gammel butikkpris: retten bruker den justerte prisen, og det står hvilken som er anslått", () => {
    const priceDate = "2026-08-19T07:00:00.000Z";
    const viewWith = (adjustment?: PriceAdjustment) =>
      pipelineRecipeView(
        Recipe.parse({ ...base, ingredients: [grams(pricedIngredient.id, 100)] }),
        undefined,
        undefined,
        undefined,
        undefined,
        {
          ...SEED_PRICE_EXPANSION,
          adjustmentByIngredientId: new Map(adjustment ? [[pricedIngredient.id, adjustment]] : []),
        },
      );
    const estimated = viewWith({
      kind: "adjusted",
      storeNokPerKg: 10,
      priceDate,
      factor: 1.05,
      groupCode: "01.1",
      groupLabel: "Matvarer",
      fromMonth: "2026M08",
      toMonth: "2026M11",
    });
    expect(estimated.priceEstimatedIngredients).toEqual([pricedIngredient.canonicalName]);
    expect(estimated.ingredientContributions[0]!.priceEstimatedFrom).toBe(priceDate);
    expect(estimated.priceSources.map((source) => source.id)).toEqual(["src-kassalapp", "src-ssb"]);

    // Ukjent dato er ikke et anslag, men det sies fra.
    const undated = viewWith({ kind: "unadjusted", reason: "unknown_date" });
    expect(undated.priceEstimatedIngredients).toEqual([]);
    expect(undated.priceUnadjustedIngredients).toEqual([pricedIngredient.canonicalName]);

    const fresh = viewWith();
    expect(fresh.priceUnadjustedIngredients).toEqual([]);
    expect(fresh.priceSources.map((source) => source.id)).toEqual(["src-kassalapp"]);
  });

  it("ingen linjer med pris: ingen kr per porsjon og ingen priskilde", () => {
    const view = viewWith([grams(withoutPrice.id, 100)]);
    expect(view.pricePerServingNok).toBeUndefined();
    expect(view.priceRangeLowNok).toBeUndefined();
    expect(view.priceSources).toEqual([]);
    expect(view.priceComplete).toBeUndefined();
  });

  it("ingen linjer med masse: ingen nærings- eller klimatall", () => {
    const view = viewWith([
      {
        ingredientId: withoutPieceWeight.id,
        displayQuantity: 1,
        displayUnit: "stk",
        optional: false,
      },
    ]);
    expect(view.nutritionRows).toBeNull();
    expect(view.environmentRows).toBeNull();
    expect(view.pricePerServingNok).toBeUndefined();
    expect(view.energyPerServingKcal).toBeNull();
  });
});
