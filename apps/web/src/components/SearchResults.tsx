"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { EmptyState, Icon } from "@etisk-mat/ui";
import { EntityThumbnail } from "@/components/EntityThumbnail";
import { RecipeCard } from "@/components/RecipeCard";
import type { RecipeListItem } from "@/lib/recipe-list";
import type { IngredientSearchItem } from "@/lib/search-data";
import { usePreferences } from "@/lib/preferences/usePreferences";
import type { ServerPreferences } from "@/lib/preferences/types";
import { partitionByExclusions } from "@/lib/exclusions";
import { priceEstimateLabel } from "@/lib/format-price";

/* Samlet søk: viser treff blant både oppskrifter og enkeltingredienser. */

function recipeMeta(item: RecipeListItem): { icon: "clock" | "price"; label: string }[] {
  const meta: { icon: "clock" | "price"; label: string }[] = [];
  if (item.totalTimeMinutes != null)
    meta.push({ icon: "clock", label: `${item.totalTimeMinutes} min` });
  const price = priceEstimateLabel(item);
  if (price != null) meta.push({ icon: "price", label: `${price} per porsjon` });
  return meta;
}

export function SearchResults({
  recipes,
  ingredients,
  initialQuery,
  serverInitial,
}: {
  recipes: RecipeListItem[];
  ingredients: IngredientSearchItem[];
  initialQuery: string;
  serverInitial: ServerPreferences | null;
}) {
  const [q, setQ] = useState(initialQuery);
  const [showExcluded, setShowExcluded] = useState(false);
  const { prefs } = usePreferences(serverInitial);
  const query = q.trim().toLowerCase();

  const allRecipeHits = useMemo(
    () => (query ? recipes.filter((item) => item.searchText.includes(query)) : recipes),
    [recipes, query],
  );
  // Skjul retter med allergener/ingredienser brukeren unngår (satt i profilen) – som i oppskriftslista.
  const exclusion = useMemo(
    () => ({
      excludedAllergens: prefs.ingredients.excludedAllergens ?? [],
      excludedIngredientIds: prefs.ingredients.excludedIngredientIds ?? [],
    }),
    [prefs.ingredients.excludedAllergens, prefs.ingredients.excludedIngredientIds],
  );
  const { visible: visibleRecipes, hidden } = useMemo(
    () => partitionByExclusions(allRecipeHits, exclusion),
    [allRecipeHits, exclusion],
  );
  const recipeHits = showExcluded ? allRecipeHits : visibleRecipes;
  const ingredientHits = useMemo(
    () => (query ? ingredients.filter((item) => item.searchText.includes(query)) : ingredients),
    [ingredients, query],
  );

  const nothing = allRecipeHits.length === 0 && ingredientHits.length === 0;

  return (
    <div className="emd-page lx-page lx-page--search">
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">
            <Icon name="search" size={26} />
            Søk
          </h1>
          <p className="em-muted" style={{ fontSize: 14, marginTop: 6 }}>
            Søker i både oppskrifter og ingredienser.
          </p>
        </div>
      </div>

      <div style={{ marginBottom: 22 }}>
        <div className="em-search">
          <Icon name="search" size={18} />
          <input
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Søk oppskrift eller ingrediens …"
            aria-label="Søk oppskrift eller ingrediens"
            autoFocus
          />
          {q ? (
            <button
              type="button"
              className="em-sheet__close"
              style={{ width: 24, height: 24 }}
              onClick={() => setQ("")}
              aria-label="Tøm søk"
            >
              <Icon name="close" size={13} />
            </button>
          ) : null}
        </div>
      </div>

      {nothing ? (
        <EmptyState
          icon="search"
          title="Ingen treff"
          text="Verken oppskrifter eller ingredienser passer søket. Prøv et annet ord."
        />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 30 }}>
          {recipeHits.length > 0 || hidden.length > 0 ? (
            <section>
              {recipeHits.length > 0 ? (
                <div className="em-eyebrow" style={{ marginBottom: 12 }}>
                  Oppskrifter · {recipeHits.length}
                </div>
              ) : null}
              {hidden.length > 0 ? (
                <div
                  className="em-card em-card--pad"
                  style={{
                    marginBottom: 12,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    fontSize: 13,
                  }}
                >
                  <span className="em-muted">
                    {showExcluded
                      ? `Viser ${hidden.length} ${hidden.length === 1 ? "rett" : "retter"} du vanligvis filtrerer bort.`
                      : `${hidden.length} ${hidden.length === 1 ? "rett er" : "retter er"} skjult pga. allergener eller ingredienser du unngår.`}
                  </span>
                  <button
                    type="button"
                    className="em-linkbtn"
                    onClick={() => setShowExcluded((v) => !v)}
                  >
                    {showExcluded ? "Skjul dem" : "Vis dem likevel"}
                  </button>
                </div>
              ) : null}
              <div className="emd-cards lx-cards">
                {recipeHits.map((recipe) => (
                  <RecipeCard
                    key={recipe.slug}
                    href={`/oppskrifter/${recipe.slug}`}
                    title={recipe.title}
                    description={recipe.description}
                    meta={recipeMeta(recipe)}
                    chips={recipe.dietChips}
                    rating={recipe.rating}
                    scores={recipe.scores}
                    imageUrl={recipe.imageUrl}
                  />
                ))}
              </div>
            </section>
          ) : null}

          {ingredientHits.length > 0 ? (
            <section>
              <div className="em-eyebrow" style={{ marginBottom: 12 }}>
                Ingredienser · {ingredientHits.length}
              </div>
              <div className="emd-cards lx-ingcards">
                {ingredientHits.map((ingredient) => (
                  <Link
                    key={ingredient.slug}
                    href={`/ingredienser/${ingredient.slug}`}
                    className="em-card em-card--pad lx-ingcard"
                    style={{
                      textDecoration: "none",
                      color: "inherit",
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                    }}
                  >
                    <EntityThumbnail
                      imageUrl={ingredient.imageUrl}
                      icon="ingredient"
                      size={30}
                      className="em-srcrow__icon"
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="lx-ingcard__name" style={{ fontWeight: 600, fontSize: 15 }}>
                        {ingredient.name}
                      </div>
                      <div className="em-faint lx-ingcard__alias" style={{ fontSize: 12 }}>
                        {ingredient.sub}
                      </div>
                    </div>
                    <Icon name="chevron" size={15} style={{ color: "var(--em-ink-3)" }} />
                  </Link>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
