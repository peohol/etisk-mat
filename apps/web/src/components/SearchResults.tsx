"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { EmptyState, Icon } from "@etisk-mat/ui";
import { RecipeCard } from "@/components/RecipeCard";
import type { RecipeListItem } from "@/components/RecipesList";
import type { IngredientSearchItem } from "@/lib/search-data";
import { priceEstimateLabel } from "@/lib/format-price";

/* Samlet søk: viser treff blant både oppskrifter og enkeltingredienser. */

function recipeMeta(item: RecipeListItem): { icon: "clock" | "price"; label: string }[] {
  const meta: { icon: "clock" | "price"; label: string }[] = [];
  if (item.totalTimeMinutes != null) meta.push({ icon: "clock", label: `${item.totalTimeMinutes} min` });
  const price = priceEstimateLabel(item);
  if (price != null) meta.push({ icon: "price", label: `${price} per porsjon` });
  return meta;
}

export function SearchResults({
  recipes,
  ingredients,
  initialQuery,
}: {
  recipes: RecipeListItem[];
  ingredients: IngredientSearchItem[];
  initialQuery: string;
}) {
  const [q, setQ] = useState(initialQuery);
  const query = q.trim().toLowerCase();

  const recipeHits = useMemo(
    () => (query ? recipes.filter((item) => item.searchText.includes(query)) : recipes),
    [recipes, query],
  );
  const ingredientHits = useMemo(
    () => (query ? ingredients.filter((item) => item.searchText.includes(query)) : ingredients),
    [ingredients, query],
  );

  const nothing = recipeHits.length === 0 && ingredientHits.length === 0;

  return (
    <div className="emd-page">
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">Søk</h1>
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
          {recipeHits.length > 0 ? (
            <section>
              <div className="em-eyebrow" style={{ marginBottom: 12 }}>
                Oppskrifter · {recipeHits.length}
              </div>
              <div className="emd-cards">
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
              <div className="emd-cards">
                {ingredientHits.map((ingredient) => (
                  <Link
                    key={ingredient.slug}
                    href={`/ingredienser/${ingredient.slug}`}
                    className="em-card em-card--pad"
                    style={{
                      textDecoration: "none",
                      color: "inherit",
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                    }}
                  >
                    <span className="em-srcrow__icon">
                      <Icon name="ingredient" size={16} />
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 15 }}>{ingredient.name}</div>
                      <div className="em-faint" style={{ fontSize: 12 }}>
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
