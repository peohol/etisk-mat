import { describe, expect, it } from "vitest";
import {
  applyRecipeOverride,
  applyRecipeOverrideIfAny,
  overridePreservesIngredientPositions,
  type RecipeIngredient,
  type RecipeOverride,
} from "@etisk-mat/domain";
import { loadFallbackRecipes } from "./pipeline-corpus";

/** Testene her gjelder ikke stegenes kobling til ingrediensene, så navnene trengs ikke. */
const noNames = () => undefined;

/** Predikatet leser kun `ingredientId`, så minimale objekter holder. */
const ing = (id: string) => ({ ingredientId: id }) as RecipeIngredient;

describe("overridePreservesIngredientPositions", () => {
  it("true ved samme ingredientId per posisjon (mengde-/enhetsendring)", () => {
    expect(overridePreservesIngredientPositions([ing("a"), ing("b")], [ing("a"), ing("b")])).toBe(
      true,
    );
  });

  it("true ved rent tillegg på slutten", () => {
    expect(overridePreservesIngredientPositions([ing("a")], [ing("a"), ing("b")])).toBe(true);
  });

  it("false ved fjerning (kortere liste)", () => {
    expect(overridePreservesIngredientPositions([ing("a"), ing("b")], [ing("a")])).toBe(false);
  });

  it("false ved omrokering", () => {
    expect(overridePreservesIngredientPositions([ing("a"), ing("b")], [ing("b"), ing("a")])).toBe(
      false,
    );
  });

  it("false ved innsetting i midten", () => {
    expect(
      overridePreservesIngredientPositions([ing("a"), ing("b")], [ing("a"), ing("c"), ing("b")]),
    ).toBe(false);
  });
});

describe("applyRecipeOverride (mot en ekte bunt-oppskrift)", () => {
  const recipe = loadFallbackRecipes().find(
    (r) =>
      r.structuredSteps !== undefined && r.structuredSteps.length > 0 && r.ingredients.length >= 2,
  );

  it("finnes en testoppskrift med strukturerte steg og ≥ 2 ingredienser", () => {
    expect(recipe).toBeDefined();
  });

  it("erstatter ingredienslista og BEHOLDER strukturerte steg ved posisjonsbevarende endring", () => {
    if (!recipe) return;
    const override: RecipeOverride = { recipeId: recipe.id, ingredients: recipe.ingredients };
    const applied = applyRecipeOverride(recipe, override, noNames);
    expect(applied.ingredients).toHaveLength(recipe.ingredients.length);
    expect(applied.structuredSteps).toBeDefined();
  });

  it("slipper strukturerte steg ved fjerning (posisjoner forskjøvet)", () => {
    if (!recipe) return;
    const override: RecipeOverride = {
      recipeId: recipe.id,
      ingredients: recipe.ingredients.slice(1),
    };
    const applied = applyRecipeOverride(recipe, override, noNames);
    expect(applied.ingredients).toHaveLength(recipe.ingredients.length - 1);
    expect(applied.structuredSteps).toBeUndefined();
  });

  it("bruker OVERSTYRTE steg (ADR 0152) og regenererer den flate fallback-listen", () => {
    if (!recipe) return;
    const override: RecipeOverride = {
      recipeId: recipe.id,
      // Kortere liste (posisjoner ikke bevart) – men overstyrte steg gjelder likevel, siden de er
      // validert mot overleggets egen liste.
      ingredients: recipe.ingredients.slice(0, 1),
      presentation: {
        structuredSteps: [
          {
            id: "step-admin-1",
            order: 0,
            kind: "cook",
            text: "Stek alt i panna.",
            ingredientRefs: [{ recipeIngredientPosition: 0 }],
            equipment: ["stekepanne"],
            introducesContainers: [],
            usesContainerIds: [],
            dependsOn: [],
          },
        ],
        equipment: ["stekepanne"],
        details: { title: "Redigert tittel", servings: 6 },
      },
    };
    const applied = applyRecipeOverride(recipe, override, noNames);
    expect(applied.structuredSteps).toHaveLength(1);
    expect(applied.steps).toEqual(["Stek alt i panna."]);
    expect(applied.preparationSteps).toEqual([]);
    expect(applied.cookingSteps).toEqual([]);
    expect(applied.equipment).toEqual(["stekepanne"]);
    expect(applied.title).toBe("Redigert tittel");
    expect(applied.servings).toBe(6);
  });

  it("tom beskrivelse i detaljene fjerner buntens beskrivelse", () => {
    const withDescription = loadFallbackRecipes().find((r) => r.description);
    expect(withDescription).toBeDefined();
    if (!withDescription) return;
    const applied = applyRecipeOverride(
      withDescription,
      {
        recipeId: withDescription.id,
        ingredients: withDescription.ingredients,
        presentation: { details: { description: "" } },
      },
      noNames,
    );
    expect(applied.description).toBeUndefined();
  });

  it("totalTimeMinutes: null fjerner buntens tid; utelatt beholder den (Codex P2 på #456)", () => {
    const withTime = loadFallbackRecipes().find((r) => r.totalTimeMinutes !== undefined);
    expect(withTime).toBeDefined();
    if (!withTime) return;
    const cleared = applyRecipeOverride(
      withTime,
      {
        recipeId: withTime.id,
        ingredients: withTime.ingredients,
        presentation: { details: { totalTimeMinutes: null } },
      },
      noNames,
    );
    expect(cleared.totalTimeMinutes).toBeUndefined();
    const untouched = applyRecipeOverride(
      withTime,
      {
        recipeId: withTime.id,
        ingredients: withTime.ingredients,
        presentation: { details: { title: "Ny tittel" } },
      },
      noNames,
    );
    expect(untouched.totalTimeMinutes).toBe(withTime.totalTimeMinutes);
  });
});

describe("applyRecipeOverrideIfAny", () => {
  it("returnerer oppskriften UENDRET (referanselikt) uten et overlegg", () => {
    const recipe = loadFallbackRecipes()[0];
    expect(recipe).toBeDefined();
    if (!recipe) return;
    expect(applyRecipeOverrideIfAny(recipe, new Map(), noNames)).toBe(recipe);
  });

  it("anvender overlegget når det finnes for oppskriften", () => {
    const recipe = loadFallbackRecipes()[0];
    if (!recipe) return;
    const override: RecipeOverride = { recipeId: recipe.id, ingredients: recipe.ingredients };
    const applied = applyRecipeOverrideIfAny(recipe, new Map([[recipe.id, override]]), noNames);
    // Et nytt objekt (overlegget ble anvendt), men samme antall linjer.
    expect(applied).not.toBe(recipe);
    expect(applied.ingredients).toHaveLength(recipe.ingredients.length);
  });
});
