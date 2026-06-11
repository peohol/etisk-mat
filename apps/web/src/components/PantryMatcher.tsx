"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  IngredientPreferences,
  matchRecipesByPantry,
  type IngredientCategory,
  type MatchIngredientLike,
  type MatchRecipeLike,
} from "@etisk-mat/domain";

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
  /** Forhåndsvalgt utvalg (lagret «hva har jeg» for innlogget bruker). */
  initialAvailableIds?: string[];
}

const MEAT_FISH: IngredientCategory[] = ["kjøtt", "fisk_skalldyr"];

export function PantryMatcher({ ingredients, recipes, initialAvailableIds }: PantryMatcherProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set(initialAvailableIds ?? []));
  const [query, setQuery] = useState("");
  const [substituteMeat, setSubstituteMeat] = useState(false);

  const ingredientsById = useMemo(
    () => new Map<string, MatchIngredientLike>(ingredients.map((i) => [i.id, i])),
    [ingredients],
  );
  const nameById = useMemo(
    () => new Map(ingredients.map((i) => [i.id, i.name])),
    [ingredients],
  );

  const vegAlternatives = useMemo(
    () => ingredients.filter((i) => i.category === "belgfrukt").map((i) => i.id),
    [ingredients],
  );

  const preferences = useMemo(() => {
    if (!substituteMeat || vegAlternatives.length === 0) return undefined;
    return IngredientPreferences.parse({
      excludedCategories: MEAT_FISH,
      substitutions: MEAT_FISH.map((category) => ({
        fromCategory: category,
        toIngredientIds: vegAlternatives,
      })),
    });
  }, [substituteMeat, vegAlternatives]);

  const results = useMemo(
    () =>
      matchRecipesByPantry({
        recipes,
        availableIngredientIds: [...selected],
        ingredientsById,
        preferences,
      }),
    [recipes, selected, ingredientsById, preferences],
  );

  const recipeById = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);

  const filteredIngredients = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? ingredients.filter((i) => i.name.toLowerCase().includes(q)) : ingredients;
  }, [ingredients, query]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="grid gap-8 md:grid-cols-[20rem_1fr]">
      <section aria-labelledby="kurv-tittel" className="space-y-3">
        <h2 id="kurv-tittel" className="text-lg font-semibold">
          Hva har du tilgjengelig?
        </h2>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Søk etter ingrediens…"
          className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={substituteMeat}
            onChange={(e) => setSubstituteMeat(e.target.checked)}
          />
          Erstatt kjøtt/fisk med tilgjengelige vegetariske alternativer
        </label>
        <ul className="max-h-[28rem] space-y-1 overflow-y-auto pr-2">
          {filteredIngredients.map((ingredient) => (
            <li key={ingredient.id}>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={selected.has(ingredient.id)}
                  onChange={() => toggle(ingredient.id)}
                />
                {ingredient.name}
              </label>
            </li>
          ))}
        </ul>
        {selected.size > 0 ? (
          <button
            type="button"
            onClick={() => setSelected(new Set())}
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
