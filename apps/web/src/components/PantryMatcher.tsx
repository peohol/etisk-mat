"use client";

import { ChoiceFields } from "@/components/ChoiceFields";
import { CoverageDial } from "@/components/CoverageDial";
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  matchRecipesByPantry,
  IngredientCategory,
  INGREDIENT_CATEGORY_LABELS_NB,
  mayContainAnyAllergen,
  type Allergen,
  type RecipeAllergens,
  type MatchIngredientLike,
  type MatchRecipeLike,
} from "@etisk-mat/domain";
import { EmptyInline, Icon } from "@etisk-mat/ui";
import { usePreferences } from "@/lib/preferences/usePreferences";
import type { PersistedPreferences, ServerPreferences } from "@/lib/preferences/types";
import type { IngredientSearchItem } from "@/lib/search-data";
import { AddToShoppingListButton } from "@/components/AddToShoppingListButton";
import { AllergenFilterControl } from "@/components/AllergenFilterControl";
import { EntityThumbnail } from "@/components/EntityThumbnail";
import { useRoomBelow, useScrollHints } from "@/components/scroll-panel";

export interface PantryIngredient {
  id: string;
  name: string;
  category: IngredientCategory;
}

export interface PantryRecipe extends MatchRecipeLike {
  title: string;
  slug: string;
  /** Allergenene i retten, for å skjule den når brukeren filtrerer bort et allergen. */
  allergens: RecipeAllergens;
  /** Miniatyrbilde (ADR 0150), når oppskriften har ett. */
  imageUrl?: string;
}

export interface PantryMatcherProps {
  ingredients: PantryIngredient[];
  recipes: PantryRecipe[];
  isLoggedIn: boolean;
  serverInitial: ServerPreferences | null;
  /** Recipe-id-er som allerede ligger i brukerens handleliste (for «I handlelista»-tilstand). */
  plannedRecipeIds: string[];
  /** Søkbare ingredienser for allergen-kontrollens «legg til ingrediens å unngå». */
  searchIngredients: IngredientSearchItem[];
}

const MEAT_FISH: IngredientCategory[] = ["kjøtt", "fisk_skalldyr"];

export function PantryMatcher({
  ingredients,
  recipes,
  isLoggedIn,
  serverInitial,
  plannedRecipeIds,
  searchIngredients,
}: PantryMatcherProps) {
  const plannedRecipes = useMemo(() => new Set(plannedRecipeIds), [plannedRecipeIds]);
  // Auto-lagrende preferanser: utvalget og erstatt-bryteren huskes uten egen lagre-knapp.
  const { prefs, update, remember, setRemember, ready } = usePreferences(serverInitial);
  const [query, setQuery] = useState("");
  const card = useRef<HTMLElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useRoomBelow(card);
  useScrollHints(list);
  const selected = useMemo(() => new Set(prefs.pantryIngredientIds), [prefs.pantryIngredientIds]);
  const isMeatFishRule = (cat: IngredientCategory | undefined): boolean =>
    cat !== undefined && MEAT_FISH.includes(cat);
  const substituteMeat = prefs.ingredients.substitutions.some((s) =>
    isMeatFishRule(s.fromCategory),
  );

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
  // Skjul forslag der vi ikke kan utelukke et allergen brukeren filtrerer bort (profilen/filteret).
  // Ingrediensutelatelser håndteres allerede av selve matchingen (dekning/erstatning), så vi rører
  // dem ikke her – det ville brutt «erstatt kjøtt/fisk»-funksjonen.
  const visibleResults = useMemo(
    () =>
      results.filter((match) => {
        const recipe = recipeById.get(match.recipeId);
        return (
          !recipe ||
          !mayContainAnyAllergen(recipe.allergens, prefs.ingredients.excludedAllergens ?? [])
        );
      }),
    [results, recipeById, prefs.ingredients.excludedAllergens],
  );
  const hiddenByAllergen = results.length - visibleResults.length;

  // Allergen-kontrollen (delt med oppskriftsfilteret) redigerer de samme preferansene.
  const excludedAllergenList = prefs.ingredients.excludedAllergens ?? [];
  const excludedIngredientIds = prefs.ingredients.excludedIngredientIds ?? [];
  const setIngredientPrefs = (patch: Partial<PersistedPreferences["ingredients"]>) =>
    update({ ingredients: { ...prefs.ingredients, ...patch } });
  const toggleAllergen = (allergen: Allergen) =>
    setIngredientPrefs({
      excludedAllergens: excludedAllergenList.includes(allergen)
        ? excludedAllergenList.filter((current) => current !== allergen)
        : [...excludedAllergenList, allergen],
    });
  const addExcludedIngredient = (id: string) => {
    if (excludedIngredientIds.includes(id)) return;
    setIngredientPrefs({ excludedIngredientIds: [...excludedIngredientIds, id] });
  };
  const removeExcludedIngredient = (id: string) =>
    setIngredientPrefs({
      excludedIngredientIds: excludedIngredientIds.filter((current) => current !== id),
    });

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
              excludedAllergens: current.excludedAllergens,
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
              excludedAllergens: current.excludedAllergens,
              substitutions: otherSubs,
            },
    });
  }

  const sorted = useMemo(
    () => [...ingredients].sort((a, b) => a.name.localeCompare(b.name, "nb-NO")),
    [ingredients],
  );
  const filteredIngredients = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? sorted.filter((i) => i.name.toLowerCase().includes(q)) : sorted;
  }, [sorted, query]);
  // Gruppér på kategori (Krydder og urter, Grønnsak osv.) i fast domene-rekkefølge; innenfor hver
  // kategori beholdes den alfabetiske sorteringen fra `sorted`.
  const groupedIngredients = useMemo(() => {
    const byCategory = new Map<IngredientCategory, PantryIngredient[]>();
    for (const ingredient of filteredIngredients) {
      const items = byCategory.get(ingredient.category) ?? [];
      items.push(ingredient);
      byCategory.set(ingredient.category, items);
    }
    return IngredientCategory.options
      .filter((category) => byCategory.has(category))
      .map((category) => ({
        category,
        label: INGREDIENT_CATEGORY_LABELS_NB[category],
        items: byCategory.get(category) ?? [],
      }));
  }, [filteredIngredients]);

  return (
    <div className="emd-list">
      <aside className="emd-rail lx-pantry">
        <section
          ref={card}
          aria-labelledby="kurv-tittel"
          className="em-card em-card--pad lx-pantry__card"
          style={{ display: "flex", flexDirection: "column", gap: 12 }}
        >
          <div>
            <h2 id="kurv-tittel" className="em-display" style={{ fontSize: 17 }}>
              Hva har du tilgjengelig?
            </h2>
            <p className="em-faint" style={{ fontSize: 11.5, marginTop: 3 }}>
              {remember
                ? "Utvalget huskes automatisk."
                : "Huking huskes ikke (skrudd av i Oppskrifter)."}
            </p>
          </div>
          <ChoiceFields ready={ready}>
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
                onChange={(e) => setSubstitute(e.target.checked)}
              />
              Erstatt kjøtt/fisk med tilgjengelige vegetariske alternativer
            </label>
            <div
              ref={list}
              className="lx-pantry__list lx-scrollhints"
              style={{
                maxHeight: 420,
                overflowY: "auto",
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              {groupedIngredients.length === 0 ? (
                <p className="em-faint" style={{ fontSize: 12, margin: 0 }}>
                  Ingen ingredienser passer søket.
                </p>
              ) : (
                groupedIngredients.map((group) => (
                  <div key={group.category}>
                    <div className="em-eyebrow" style={{ marginBottom: 6 }}>
                      {group.label}
                    </div>
                    <ul
                      style={{
                        listStyle: "none",
                        margin: 0,
                        padding: 0,
                        display: "flex",
                        flexDirection: "column",
                        gap: 2,
                      }}
                    >
                      {group.items.map((ingredient) => (
                        <li key={ingredient.id}>
                          <label className="em-checkrow">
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
                  </div>
                ))
              )}
            </div>
            {selected.size > 0 ? (
              <button
                type="button"
                onClick={() => update({ pantryIngredientIds: [] })}
                className="em-linkbtn"
              >
                Nullstill ({selected.size} valgt)
              </button>
            ) : null}

            {/* Allergen-kontrollen er nederst i SAMME kort, skilt fra ingrediensvalget med en linje. */}
            <hr className="em-divider" />

            <AllergenFilterControl
              ingredients={searchIngredients}
              excludedAllergens={excludedAllergenList}
              excludedIngredientIds={excludedIngredientIds}
              onToggleAllergen={toggleAllergen}
              onAddIngredient={addExcludedIngredient}
              onRemoveIngredient={removeExcludedIngredient}
              remember={remember}
              setRemember={setRemember}
            />
          </ChoiceFields>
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
          <>
            {hiddenByAllergen > 0 ? (
              <p className="em-muted" style={{ fontSize: 13, margin: "0 0 10px" }}>
                {hiddenByAllergen} {hiddenByAllergen === 1 ? "rett er" : "retter er"} skjult fordi
                de har, eller kan ha, allergener du unngår.
              </p>
            ) : null}
            <ul
              style={{
                listStyle: "none",
                margin: 0,
                padding: 0,
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              {visibleResults.map((match) => {
                const recipe = recipeById.get(match.recipeId);
                if (!recipe) return null;
                const pct = Math.round(match.coverage * 100);
                const complete = match.missing.length === 0;
                return (
                  <li key={match.recipeId} className="em-card em-card--pad lx-match">
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                      <EntityThumbnail
                        imageUrl={recipe.imageUrl}
                        icon="book"
                        size={44}
                        radius={8}
                      />
                      <div className="lx-match__main" style={{ flex: 1, minWidth: 0 }}>
                        <div
                          className="lx-match__head"
                          style={{
                            display: "flex",
                            alignItems: "flex-start",
                            justifyContent: "space-between",
                            gap: 12,
                          }}
                        >
                          <Link
                            href={`/oppskrifter/${recipe.slug}`}
                            className="em-display"
                            style={{
                              fontSize: 17,
                              fontWeight: 600,
                              color: "var(--em-ink)",
                              textDecoration: "none",
                            }}
                          >
                            {recipe.title}
                          </Link>
                          <div
                            className="lx-match__side"
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "flex-end",
                              gap: 8,
                              flexShrink: 0,
                            }}
                          >
                            <span
                              className={`em-chip lx-match__coverage ${complete ? "em-chip--good" : "em-chip--neutral"}`}
                            >
                              <CoverageDial share={match.coverage} />
                              {pct} % dekket
                            </span>
                            {isLoggedIn ? (
                              <AddToShoppingListButton
                                recipeId={match.recipeId}
                                missingIngredientIds={match.missing}
                                initialPlanned={plannedRecipes.has(match.recipeId)}
                              />
                            ) : null}
                          </div>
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
                          <p
                            style={{
                              fontSize: 13,
                              marginTop: 7,
                              color: "var(--em-good)",
                              fontWeight: 600,
                            }}
                          >
                            Du har alt du trenger.
                          </p>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
