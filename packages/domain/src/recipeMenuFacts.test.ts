import { describe, expect, it } from "vitest";
import type { Recipe } from "./recipe";
import {
  menuFactsBasis,
  menuFactsErrors,
  menuFactsWarnings,
  RecipeMenuFacts,
} from "./recipeMenuFacts";

const facts: RecipeMenuFacts = {
  mainIngredientIds: ["ing-laks"],
  time: {
    activeMinutes: { low: 14, high: 26 },
    totalMinutes: { low: 42, high: 60 },
    advanceMinutes: 0,
    basis: "Panering 10–15 minutter, steking 25 minutter i ovnen.",
  },
  difficulty: { level: "middels", reason: "Paneringen kan løsne fra fisken." },
  cuisine: null,
  leftover: { suitable: null, freezable: null, reason: "Kilden sier ikke noe om rester." },
  confidence: 0.5,
};

const recipe = {
  servings: 4,
  totalTimeMinutes: 50,
  ingredients: [{ ingredientId: "ing-laks" }, { ingredientId: "ing-panko" }],
  structuredSteps: [{ text: "Stek fisken.", timer: { durationSeconds: 1500, label: "Ovn" } }],
} as unknown as Recipe;

describe("RecipeMenuFacts", () => {
  it("godtar ukjent tid, vanskelighet og kjøkken, men krever en hovedråvare", () => {
    const unknown = { ...facts, time: null, difficulty: null };
    expect(RecipeMenuFacts.safeParse(unknown).success).toBe(true);
    expect(RecipeMenuFacts.safeParse({ ...unknown, mainIngredientIds: [] }).success).toBe(false);
  });

  it("avviser aktiv tid som er lengre enn totaltiden, og snudde intervaller", () => {
    const withTime = (time: object) =>
      RecipeMenuFacts.safeParse({ ...facts, time: { ...facts.time, ...time } }).success;
    expect(withTime({ activeMinutes: { low: 14, high: 61 } })).toBe(false);
    expect(withTime({ totalMinutes: { low: 60, high: 42 } })).toBe(false);
    expect(withTime({ totalMinutes: { low: 42, high: 60 } })).toBe(true);
  });

  it("avviser et kjøkken utenfor listen", () => {
    expect(RecipeMenuFacts.safeParse({ ...facts, cuisine: "italiensk" }).success).toBe(true);
    expect(RecipeMenuFacts.safeParse({ ...facts, cuisine: "fusion" }).success).toBe(false);
  });
});

describe("menuFactsBasis", () => {
  it("endres når råvarer, porsjoner eller tider endres, men ikke av ny ordlyd eller rekkefølge", () => {
    const basis = menuFactsBasis(recipe);
    const reworded = {
      ...recipe,
      ingredients: [...recipe.ingredients].reverse(),
      structuredSteps: recipe.structuredSteps!.map((step) => ({ ...step, text: "Stek den." })),
    };
    expect(menuFactsBasis(reworded)).toBe(basis);
    expect(menuFactsBasis({ ...recipe, servings: 2 })).not.toBe(basis);
    expect(menuFactsBasis({ ...recipe, ingredients: [recipe.ingredients[0]!] })).not.toBe(basis);
    expect(menuFactsBasis({ ...recipe, structuredSteps: [] })).not.toBe(basis);
  });

  it("endres når mengden eller tilstanden til en råvare endres", () => {
    const beans = (line: object) =>
      menuFactsBasis({
        ...recipe,
        ingredients: [{ ingredientId: "ing-bonner", ...line }] as Recipe["ingredients"],
      });
    const dried = beans({ canonicalQuantity: 200, canonicalUnit: "g", note: "tørkede" });
    expect(beans({ canonicalQuantity: 200, canonicalUnit: "g", note: "ferdigkokte" })).not.toBe(
      dried,
    );
    expect(beans({ canonicalQuantity: 400, canonicalUnit: "g", note: "tørkede" })).not.toBe(dried);
  });
});

describe("menuFactsErrors og menuFactsWarnings", () => {
  it("finner en hovedråvare som ikke er i retten, og en tid kortere enn ett av stegene", () => {
    expect(menuFactsErrors(facts, recipe)).toEqual([]);
    expect(menuFactsErrors({ ...facts, mainIngredientIds: ["ing-torsk"] }, recipe)).toHaveLength(1);
    const short = {
      ...facts.time!,
      activeMinutes: { low: 5, high: 10 },
      totalMinutes: { low: 10, high: 20 },
    };
    expect(menuFactsErrors({ ...facts, time: short }, recipe)).toHaveLength(1);
    // Det lange steget kan være forberedelsen i forveien.
    expect(menuFactsErrors({ ...facts, time: { ...short, advanceMinutes: 5 } }, recipe)).toEqual(
      [],
    );
  });

  it("sier fra når kilden er uenig om tid eller vanskelighet", () => {
    expect(menuFactsWarnings(facts, recipe)).toEqual([]);
    expect(menuFactsWarnings(facts, { totalTimeMinutes: 25 })).toEqual([
      "Kilden oppgir 25 minutter, og anslaget er 42–60.",
    ]);
    const easy = { level: "enkel" as const, reason: "Bare å blande og steke." };
    expect(menuFactsWarnings({ ...facts, difficulty: easy, sourceDifficulty: 4 }, {})).toHaveLength(
      1,
    );
    expect(menuFactsWarnings({ ...facts, difficulty: easy, sourceDifficulty: 3 }, {})).toEqual([]);
  });
});
