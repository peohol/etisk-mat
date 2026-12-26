import { describe, expect, it } from "vitest";
import { Recipe, type Ingredient, type RecipeIngredient } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { SEED_PRICE_EXPANSION } from "@etisk-mat/public-data";
import { findPricePerGram } from "@etisk-mat/scoring";
import { loadFallbackRecipes } from "@/data/pipeline-corpus";
import { loadPipelineReference } from "@/data/published-recipes";
import { SEED_BORROW_EXPANSION } from "@/data/ingredient-data-borrow";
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

  it("pris over ett år gammel hos kilden: retten har pris, og det står hvilken som er gammel (#640)", () => {
    const viewWithPriceDate = (sourcePriceDate: string | undefined) => {
      const observations = new Map(SEED_PRICE_EXPANSION.observationByIngredientId);
      observations.set(pricedIngredient.id, {
        ...observations.get(pricedIngredient.id)!,
        sourcePriceDate,
      });
      return pipelineRecipeView(
        Recipe.parse({ ...base, ingredients: [grams(pricedIngredient.id, 100)] }),
        undefined,
        undefined,
        undefined,
        undefined,
        { ...SEED_PRICE_EXPANSION, observationByIngredientId: observations },
      );
    };
    const old = viewWithPriceDate("2023-04-14T07:00:53.000Z");
    expect(old.pricePerServingNok).toBeGreaterThan(0);
    expect(old.priceOutdatedIngredients).toEqual([pricedIngredient.canonicalName]);
    // Ukjent dato er ikke det samme som gammel.
    expect(viewWithPriceDate(undefined).priceOutdatedIngredients).toEqual([]);
  });

  it("ingen linjer med pris: ingen kr per porsjon og ingen priskilde", () => {
    const view = viewWith([grams(withoutPrice.id, 100)]);
    expect(view.pricePerServingNok).toBeUndefined();
    expect(view.priceRangeLowNok).toBeUndefined();
    expect(view.priceSource).toBeNull();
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
