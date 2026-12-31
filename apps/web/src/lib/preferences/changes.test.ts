import { UserPreferences } from "@etisk-mat/domain";
import { describe, expect, it } from "vitest";
import { applyChange, currentRecipeFilters, diffPreferences, withDeviceChanges } from "./changes";
import { DEFAULT_PREFERENCES, type PersistedPreferences } from "./types";

const prefs: PersistedPreferences = {
  pantryIngredientIds: ["ing-agurk"],
  ingredients: {
    excludedAllergens: ["melk"],
    excludedIngredientIds: ["ing-koriander"],
    excludedCategories: ["kjøtt"],
    substitutions: [
      { fromCategory: "kjøtt", toIngredientIds: ["ing-tofu"] },
      { fromIngredientId: "ing-smør", toIngredientIds: ["ing-olje", "ing-margarin"] },
    ],
  },
  recipeFilters: { ...DEFAULT_PREFERENCES.recipeFilters, meals: ["middag"], targetKcal: 600 },
};

describe("endringer i preferansene", () => {
  it("har med akkurat det som ble endret", () => {
    const after = {
      ...prefs,
      ingredients: { ...prefs.ingredients, excludedAllergens: ["sulfitt" as const] },
      recipeFilters: { ...prefs.recipeFilters, targetKcal: null },
    };
    expect(diffPreferences(prefs, after)).toEqual({
      "allergen:melk": null,
      "allergen:sulfitt": true,
      "filter:targetKcal": null,
    });
  });

  it("alle slags valg kommer uendret gjennom, begge veier", () => {
    const empty = DEFAULT_PREFERENCES;
    expect(applyChange(empty, diffPreferences(empty, prefs))).toEqual(prefs);
    expect(applyChange(prefs, diffPreferences(prefs, empty))).toEqual(empty);
    expect(diffPreferences(prefs, prefs)).toEqual({});
  });

  it("bytter en sortering som er tatt ut, når valget kommer fra en gammel fane eller enhet", () => {
    const change = { "filter:sort": "ratio-ethics", "filter:sortDir": "asc" };
    expect(applyChange(DEFAULT_PREFERENCES, change).recipeFilters).toMatchObject({
      sort: "value-for-money",
      sortDir: "asc",
    });
    expect(currentRecipeFilters({ sort: "ratio-health" as never }).sort).toBe("value-for-money");
    expect(currentRecipeFilters(undefined)).toEqual(DEFAULT_PREFERENCES.recipeFilters);
  });

  it("gir en gyldig konto med nyere tidspunkt, også når tjenerens klokke går etter", () => {
    const account = UserPreferences.parse({
      userId: "bruker-1",
      updatedAt: "2026-12-26T10:00:00.000Z",
    });
    const basedOn = account.updatedAt;
    const next = withDeviceChanges(
      account,
      "pc",
      [{ seq: 1, basedOn, change: diffPreferences(DEFAULT_PREFERENCES, prefs) }],
      Date.parse(basedOn) - 60_000,
    );
    expect(UserPreferences.parse(next)).toMatchObject({
      ...prefs,
      updatedAt: "2026-12-26T10:00:00.001Z",
    });
    // Bare valg som ikke skal forsvinne, trenger tidspunkt. Filtre og kjøkkenskap gjør det ikke.
    expect(Object.keys(next.ingredientChanges)).toEqual([
      "allergen:melk",
      "ingredient:ing-koriander",
      "category:kjøtt",
      "swap:kjøtt:",
      "swap::ing-smør",
    ]);
  });
});
