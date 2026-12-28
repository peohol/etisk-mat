import { describe, expect, it } from "vitest";
import type { Recipe } from "@etisk-mat/domain";
import { SEED_BORROW_EXPANSION } from "@/data/ingredient-data-borrow";
import { loadFallbackRecipes } from "@/data/pipeline-corpus";
import { isRecipeExcluded } from "./exclusions";
import { toRecipeListItem } from "./search-data";
import { loadRecipeViewer, pipelineRecipeView, previewSubRecipeLink } from "./recipe-data";

const template = loadFallbackRecipes()[0]!;
const milliliters = (ingredientId: string, quantity: number) => ({
  ingredientId,
  displayQuantity: quantity,
  displayUnit: "ml" as const,
  canonicalQuantity: quantity,
  canonicalUnit: "ml" as const,
  optional: false,
});
const recipe = (id: string, title: string, ingredients: Recipe["ingredients"]): Recipe => ({
  ...template,
  id,
  title,
  slug: id,
  status: "published",
  servings: 1,
  ingredients,
});

// Matvaretabellen: hakket løk 1 dl = 55 g, hakket jalapeño 1 dl = 50 g.
const relish = recipe("relish", "Løkrelish", [
  milliliters("ing-mvt-lok", 400),
  milliliters("ing-mvt-jalape-o", 100),
]);
const dip = recipe("dipp", "Dipp", [
  { ...milliliters("ing-mvt-lok", 0), displayQuantity: 1, displayUnit: "stk" as const },
  milliliters("ing-pico-de-gallo", 30),
]);
delete dip.ingredients[0]!.canonicalQuantity;
delete dip.ingredients[0]!.canonicalUnit;
const recipesById = new Map([relish, dip].map((item) => [item.id, item]));

describe("previewSubRecipeLink (#758)", () => {
  const link = (id: string, recipes = recipesById) =>
    previewSubRecipeLink(dip, 1, id, SEED_BORROW_EXPANSION, recipes);

  it("viser vekten og råvarene linjen får, og siden viser det samme", () => {
    // 220 g + 50 g = 270 g på 500 ml, altså 0,54 g/ml: 30 ml = 16,2 g, der 220/270 er løk.
    expect(link("relish")).toEqual({
      title: "Løkrelish",
      grams: 16.2,
      components: [
        { name: "Løk", grams: 13.2 },
        { name: "Jalapeño", grams: 3 },
      ],
    });
    const linked: Recipe = {
      ...dip,
      ingredients: [dip.ingredients[0]!, { ...dip.ingredients[1]!, subRecipeId: "relish" }],
    };
    const view = pipelineRecipeView(linked, SEED_BORROW_EXPANSION, recipesById);
    expect(view.ingredientContributions[1]?.grams).toBeCloseTo(16.2, 6);
    expect(view.ingredients[1]?.subRecipe?.components.map((item) => item.name)).toEqual([
      "Løk",
      "Jalapeño",
    ]);
  });

  it("viser det som spises av råvarene når vekten er med bein eller skall (#868)", () => {
    const withShell = recipe("med-skall", "Med skall", [
      {
        ingredientId: "ing-mvt-lok",
        displayQuantity: 1350,
        displayUnit: "g",
        canonicalQuantity: 1350,
        canonicalUnit: "g",
        optional: false,
        edibleWeight: { fraction: 0.74, foodId: "03.332" },
      },
    ]);
    const parent = recipe("hovedrett", "Hovedrett", [
      { ...withShell.ingredients[0]!, displayQuantity: 499.5, canonicalQuantity: 499.5 },
    ]);
    delete parent.ingredients[0]!.edibleWeight;
    parent.ingredients[0]!.subRecipeId = "med-skall";
    const recipes = new Map([withShell, parent].map((item) => [item.id, item]));
    // Hele underoppskriften er 1350 × 0,74 = 999 g, så linjen er halvparten: 499,5 g løk.
    const view = pipelineRecipeView(parent, SEED_BORROW_EXPANSION, recipes);
    expect(view.ingredients[0]?.subRecipe?.components[0]?.grams).toBeCloseTo(499.5, 6);
  });

  it("skjuler en rett for den som unngår en vare i underoppskriften", () => {
    const linked: Recipe = {
      ...dip,
      ingredients: [{ ...dip.ingredients[1]!, subRecipeId: "relish" }],
    };
    const item = toRecipeListItem(pipelineRecipeView(linked, SEED_BORROW_EXPANSION, recipesById));
    const avoid = (id: string) => ({ excludedAllergens: [], excludedIngredientIds: [id] });
    expect(isRecipeExcluded(item, avoid("ing-mvt-jalape-o"))).toBe(true);
    expect(isRecipeExcluded(item, avoid("ing-mvt-gulrot"))).toBe(false);
  });

  it("tar med allergener og varer fra en underoppskrift uten mengde", () => {
    const creamy = recipe("saus", "Rømmesaus", [
      milliliters("ing-mvt-lok", 100),
      milliliters("ing-mvt-melk", 100),
    ]);
    const toTaste = (subRecipeId: string): Recipe => ({
      ...dip,
      ingredients: [
        {
          ingredientId: "ing-pico-de-gallo",
          displayUnit: "g",
          unspecifiedQuantity: true,
          optional: false,
          subRecipeId,
        },
      ],
    });
    const view = (subRecipeId: string) =>
      pipelineRecipeView(
        toTaste(subRecipeId),
        SEED_BORROW_EXPANSION,
        new Map([[creamy.id, creamy]]),
      );

    const found = view("saus");
    expect(found.allergens.certain).toContain("melk");
    expect(found.diet).toBe("vegetarisk");
    expect(found.allIngredients.map(({ name }) => name)).toContain("Løk");
    expect(found.ingredientsKnown).toBe(true);

    // Finnes ikke underoppskriften, er innholdet ukjent.
    const missing = view("finnes-ikke");
    expect(missing.allergens.unknown).toHaveLength(1);
    expect(missing.diet).toBeNull();
    expect(missing.ingredientsKnown).toBe(false);
  });

  it("sier på norsk hva som mangler", () => {
    const lacking = recipe("relish", "Løkrelish", [
      ...relish.ingredients,
      milliliters("ing-mvt-hvitlok", 50),
    ]);
    expect(link("relish", new Map([["relish", lacking]]))).toEqual({
      problem: expect.stringContaining("«Hvitløk» i oppskriften «Løkrelish» mangler vekt"),
    });
    expect(link("finnes-ikke")).toEqual({ problem: expect.stringContaining("relish, dipp") });
  });
});

describe("loadRecipeViewer", () => {
  it("regner med råvarene i en underoppskrift fra fil-køen (#775)", async () => {
    // Pico de gallo i guacamole: er den ikke med i oppslaget, blir linjen stående uten råvarer.
    const guacamole = loadFallbackRecipes().find(({ id }) => id === "recipe-guacamole")!;
    const line = guacamole.ingredients.findIndex((item) => item.subRecipeId !== undefined);
    const view = (await loadRecipeViewer())(guacamole);
    expect(view.ingredients[line]?.subRecipe?.title).toBe("Pico de gallo");
  });
});
