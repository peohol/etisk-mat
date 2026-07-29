"use client";

import { useMemo } from "react";
import { RecipeCard } from "@/components/RecipeCard";
import type { RecipeListItem } from "@/components/RecipesList";
import { usePreferences } from "@/lib/preferences/usePreferences";
import type { PersistedPreferences } from "@/lib/preferences/types";
import { partitionByExclusions } from "@/lib/exclusions";
import { priceEstimateLabel } from "@/lib/format-price";

/* Forsidens «Topp 3»-kort. Klient-komponent slik at brukerens allergen-/ingrediensutelatelser
   (localStorage for ikke-innloggede, Supabase for innloggede) kan skjule matchende retter – akkurat
   som oppskriftslista. Den får ALLE synlige kandidater (sortert), filtrerer, og viser de tre første. */

const TOP_N = 3;

function metaFor(item: RecipeListItem): { icon: "clock" | "price"; label: string }[] {
  const meta: { icon: "clock" | "price"; label: string }[] = [];
  if (item.totalTimeMinutes != null)
    meta.push({ icon: "clock", label: `${item.totalTimeMinutes} min` });
  const price = priceEstimateLabel(item);
  if (price != null) meta.push({ icon: "price", label: `${price} per porsjon` });
  return meta;
}

export function FeaturedRecipes({
  items,
  isLoggedIn,
  serverInitial,
}: {
  items: RecipeListItem[];
  isLoggedIn: boolean;
  serverInitial: PersistedPreferences | null;
}) {
  const { prefs } = usePreferences({ isLoggedIn, serverInitial });
  const visible = useMemo(() => {
    const { visible } = partitionByExclusions(items, {
      excludedAllergens: prefs.ingredients.excludedAllergens ?? [],
      excludedIngredientIds: prefs.ingredients.excludedIngredientIds ?? [],
    });
    return visible.slice(0, TOP_N);
  }, [items, prefs.ingredients.excludedAllergens, prefs.ingredients.excludedIngredientIds]);

  if (visible.length === 0) return null;

  return (
    <div className="emd-cards">
      {visible.map((recipe) => (
        <RecipeCard
          key={recipe.slug}
          href={`/oppskrifter/${recipe.slug}`}
          title={recipe.title}
          description={recipe.description}
          meta={metaFor(recipe)}
          chips={recipe.dietChips}
          rating={recipe.rating}
          scores={recipe.scores}
          imageUrl={recipe.imageUrl}
        />
      ))}
    </div>
  );
}
