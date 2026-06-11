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
import { EmptyInline, Icon } from "@etisk-mat/ui";
// (IngredientPreferences brukes både som verdi (parse) og type.)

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
  /** Lagrede ingredienspreferanser (utelat/erstatt) for innlogget bruker. */
  savedPreferences?: IngredientPreferences;
}

const MEAT_FISH: IngredientCategory[] = ["kjøtt", "fisk_skalldyr"];

export function PantryMatcher({
  ingredients,
  recipes,
  initialAvailableIds,
  savedPreferences,
}: PantryMatcherProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set(initialAvailableIds ?? []));
  const [query, setQuery] = useState("");
  // Lagret substitusjonsvalg fra kontoen forhåndsvelger bryteren.
  const [substituteMeat, setSubstituteMeat] = useState(
    (savedPreferences?.substitutions.length ?? 0) > 0,
  );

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
    const saved = savedPreferences;
    const toggleSubstitutions =
      substituteMeat && vegAlternatives.length > 0
        ? MEAT_FISH.map((category) => ({
            fromCategory: category,
            toIngredientIds: vegAlternatives,
          }))
        : [];
    // Lagrede preferanser (utelatelser + egne regler) gjelder ALLTID; bryteren styrer kun
    // standard kjøtt/fisk-byttet. Når bryteren er av, beholdes brukerens egne regler.
    const substitutions = substituteMeat && saved ? saved.substitutions : toggleSubstitutions;
    const merged = {
      excludedIngredientIds: saved?.excludedIngredientIds ?? [],
      excludedCategories: [
        ...new Set([...(saved?.excludedCategories ?? []), ...(substituteMeat ? MEAT_FISH : [])]),
      ],
      substitutions: substitutions.length > 0 ? substitutions : toggleSubstitutions,
    };
    if (
      merged.excludedIngredientIds.length === 0 &&
      merged.excludedCategories.length === 0 &&
      merged.substitutions.length === 0
    ) {
      return undefined;
    }
    return IngredientPreferences.parse(merged);
  }, [substituteMeat, vegAlternatives, savedPreferences]);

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
    <div className="emd-list">
      <aside className="emd-rail">
        <section
          aria-labelledby="kurv-tittel"
          className="em-card em-card--pad"
          style={{ display: "flex", flexDirection: "column", gap: 12 }}
        >
          <h2 id="kurv-tittel" className="em-display" style={{ fontSize: 17 }}>
            Hva har du tilgjengelig?
          </h2>
          <div className="em-search" style={{ height: 40 }}>
            <Icon name="search" size={16} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Søk etter ingrediens …"
              aria-label="Søk etter ingrediens"
            />
            {query ? (
              <button
                type="button"
                className="em-sheet__close"
                style={{ width: 22, height: 22 }}
                onClick={() => setQuery("")}
                aria-label="Tøm søk"
              >
                <Icon name="close" size={12} />
              </button>
            ) : null}
          </div>
          <label className="em-checkrow" style={{ fontSize: 13 }}>
            <input
              type="checkbox"
              checked={substituteMeat}
              onChange={(e) => setSubstituteMeat(e.target.checked)}
            />
            Erstatt kjøtt/fisk med tilgjengelige vegetariske alternativer
          </label>
          <ul
            style={{
              listStyle: "none",
              margin: 0,
              padding: 0,
              maxHeight: 420,
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: 2,
            }}
          >
            {filteredIngredients.map((ingredient) => (
              <li key={ingredient.id}>
                <label className="em-checkrow">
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
            <button type="button" onClick={() => setSelected(new Set())} className="em-linkbtn">
              Nullstill ({selected.size} valgt)
            </button>
          ) : null}
        </section>
      </aside>

      <section aria-labelledby="forslag-tittel" className="emd-listmain">
        <h2 id="forslag-tittel" className="em-display" style={{ fontSize: 19 }}>
          Forslag til retter
        </h2>
        {selected.size === 0 ? (
          <EmptyInline
            icon="search"
            title="Velg ingrediensene du har"
            text="Så rangerer vi oppskriftene etter hvor godt de passer med det du har hjemme."
          />
        ) : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 12 }}>
            {results.map((match) => {
              const recipe = recipeById.get(match.recipeId);
              if (!recipe) return null;
              const pct = Math.round(match.coverage * 100);
              const complete = match.missing.length === 0;
              return (
                <li key={match.recipeId} className="em-card em-card--pad">
                  <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
                    <Link
                      href={`/recipes/${recipe.slug}`}
                      className="em-display"
                      style={{ fontSize: 17, fontWeight: 600, color: "var(--em-ink)", textDecoration: "none" }}
                    >
                      {recipe.title}
                    </Link>
                    <span className={`em-chip ${complete ? "em-chip--good" : "em-chip--neutral"}`}>
                      {pct} % dekket
                    </span>
                  </div>
                  {match.substituted.length > 0 ? (
                    <p className="em-muted" style={{ fontSize: 13, marginTop: 7 }}>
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
                    <p style={{ fontSize: 13, marginTop: 7, color: "var(--em-warn-ink)" }}>
                      Mangler: {match.missing.map((id) => nameById.get(id) ?? id).join(", ")}
                    </p>
                  ) : (
                    <p style={{ fontSize: 13, marginTop: 7, color: "var(--em-good)", fontWeight: 600 }}>
                      Du har alt du trenger.
                    </p>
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
