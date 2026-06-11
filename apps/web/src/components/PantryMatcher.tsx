"use client";

import { useMemo } from "react";
import Link from "next/link";
import {
  matchRecipesByPantry,
  type IngredientCategory,
  type MatchIngredientLike,
  type MatchRecipeLike,
} from "@etisk-mat/domain";
import { usePreferences } from "@/lib/preferences/usePreferences";
import type { PersistedPreferences } from "@/lib/preferences/types";

export interface PantryIngredient {
  id: string;
  name: string;
  category: IngredientCategory;
}

export interface PantryRecipe extends MatchRecipeLike {
  title: string;
  slug: string;
}

export interface PantryMatcherProps {
  ingredients: PantryIngredient[];
  recipes: PantryRecipe[];
  isLoggedIn: boolean;
  serverInitial: PersistedPreferences | null;
}

const MEAT_FISH: IngredientCategory[] = ["kjøtt", "fisk_skalldyr"];

export function PantryMatcher({ ingredients, recipes, isLoggedIn, serverInitial }: PantryMatcherProps) {
  const { prefs, update, remember } = usePreferences({ isLoggedIn, serverInitial });
  const selected = useMemo(() => new Set(prefs.pantryIngredientIds), [prefs.pantryIngredientIds]);
  const isMeatFishRule = (cat: IngredientCategory | undefined): boolean =>
    cat !== undefined && MEAT_FISH.includes(cat);
  const substituteMeat = prefs.ingredients.substitutions.some((s) => isMeatFishRule(s.fromCategory));

  const ingredientsById = useMemo(
    () => new Map<string, MatchIngredientLike>(ingredients.map((i) => [i.id, i])),
    [ingredients],
  );
  const nameById = useMemo(() => new Map(ingredients.map((i) => [i.id, i.name])), [ingredients]);
  const vegAlternatives = useMemo(
    () => ingredients.filter((i) => i.category === "belgfrukt").map((i) => i.id),
    [ingredients],
  );

  const results = useMemo(
    () =>
      matchRecipesByPantry({
        recipes,
        availableIngredientIds: prefs.pantryIngredientIds,
        ingredientsById,
        preferences: prefs.ingredients,
      }),
    [recipes, prefs.pantryIngredientIds, ingredientsById, prefs.ingredients],
  );
  const recipeById = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);

  function togglePantry(id: string) {
    const next = new Set(prefs.pantryIngredientIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    update({ pantryIngredientIds: [...next] });
  }

  function setSubstitute(on: boolean) {
    const current = prefs.ingredients;
    // Behold brukerens øvrige preferanser; endre KUN kjøtt/fisk-relaterte oppføringer.
    const otherSubs = current.substitutions.filter((s) => !isMeatFishRule(s.fromCategory));
    const otherExcluded = current.excludedCategories.filter((c) => !MEAT_FISH.includes(c));
    update({
      ingredients:
        on && vegAlternatives.length > 0
          ? {
              excludedIngredientIds: current.excludedIngredientIds,
              excludedCategories: [...otherExcluded, ...MEAT_FISH],
              substitutions: [
                ...otherSubs,
                ...MEAT_FISH.map((category) => ({
                  fromCategory: category,
                  toIngredientIds: vegAlternatives,
                })),
              ],
            }
          : {
              excludedIngredientIds: current.excludedIngredientIds,
              excludedCategories: otherExcluded,
              substitutions: otherSubs,
            },
    });
  }

  const sorted = useMemo(
    () => [...ingredients].sort((a, b) => a.name.localeCompare(b.name, "nb-NO")),
    [ingredients],
  );

  return (
    <div className="grid gap-8 md:grid-cols-[20rem_1fr]">
      <section aria-labelledby="kurv-tittel" className="space-y-3">
        <h2 id="kurv-tittel" className="text-lg font-semibold">
          Hva har du tilgjengelig?
        </h2>
        <p className="text-xs text-gray-500">
          {remember ? "Utvalget huskes automatisk." : "Huking huskes ikke (skrudd av i Oppskrifter)."}
        </p>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={substituteMeat}
            onChange={(e) => setSubstitute(e.target.checked)}
          />
          Erstatt kjøtt/fisk med tilgjengelige vegetariske alternativer
        </label>
        <ul className="max-h-[28rem] space-y-1 overflow-y-auto pr-2">
          {sorted.map((ingredient) => (
            <li key={ingredient.id}>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={selected.has(ingredient.id)}
                  onChange={() => togglePantry(ingredient.id)}
                />
                {ingredient.name}
              </label>
            </li>
          ))}
        </ul>
        {selected.size > 0 ? (
          <button
            type="button"
            onClick={() => update({ pantryIngredientIds: [] })}
            className="text-sm text-blue-700 hover:underline"
          >
            Nullstill ({selected.size} valgt)
          </button>
        ) : null}
      </section>

      <section aria-labelledby="forslag-tittel" className="space-y-3">
        <h2 id="forslag-tittel" className="text-lg font-semibold">
          Forslag til retter
        </h2>
        {selected.size === 0 ? (
          <p className="text-sm text-gray-600">
            Velg ingrediensene du har, så rangerer vi oppskriftene etter hvor godt de passer.
          </p>
        ) : (
          <ul className="space-y-3">
            {results.map((match) => {
              const recipe = recipeById.get(match.recipeId);
              if (!recipe) return null;
              const pct = Math.round(match.coverage * 100);
              return (
                <li key={match.recipeId} className="rounded-lg border border-gray-200 p-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <Link
                      href={`/recipes/${recipe.slug}`}
                      className="font-semibold text-blue-700 hover:underline"
                    >
                      {recipe.title}
                    </Link>
                    <span className="text-sm font-medium text-gray-700">{pct}% dekket</span>
                  </div>
                  {match.substituted.length > 0 ? (
                    <p className="mt-1 text-sm text-gray-600">
                      Erstattet:{" "}
                      {match.substituted
                        .map(
                          (s) =>
                            `${nameById.get(s.ingredientId) ?? s.ingredientId} → ${
                              nameById.get(s.withIngredientId) ?? s.withIngredientId
                            }`,
                        )
                        .join(", ")}
                    </p>
                  ) : null}
                  {match.missing.length > 0 ? (
                    <p className="mt-1 text-sm text-amber-800">
                      Mangler: {match.missing.map((id) => nameById.get(id) ?? id).join(", ")}
                    </p>
                  ) : (
                    <p className="mt-1 text-sm text-green-800">Du har alt du trenger.</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
