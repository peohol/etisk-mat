import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { deriveLabels, publishedRecipeViewBySlug } from "@/lib/recipe-data";
import { isRecipeSlugVisible, loadRecipeVisibility } from "@/lib/recipe-visibility";
import { getFavoriteButtonState } from "@/lib/favorites/favorites";
import { getLiveRecipeRatings } from "@/lib/ratings/live-ratings";
import { RecipeDetail } from "@/components/RecipeDetail";

// Siden viser ekte brukervurderinger (per request) og innlogget brukers egen stemme (cookies),
// så den må alltid renderes dynamisk – aldri prerendres med innbakt statistikk.
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const recipe = await publishedRecipeViewBySlug(slug);
  // Skjulte/slettede oppskrifter (ADR 0085) skal ikke lekke tittelen sin i metadata/sosial-preview.
  const visible = recipe && isRecipeSlugVisible(slug, await loadRecipeVisibility());
  return { title: visible ? `${recipe.title} – Etisk mat` : "Oppskrift – Etisk mat" };
}

export default async function RecipeDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const recipe = await publishedRecipeViewBySlug(slug);
  if (!recipe) notFound();

  // Skjulte/slettede oppskrifter (admin-overlegg, ADR 0085) er ikke offentlig tilgjengelige.
  if (!isRecipeSlugVisible(slug, await loadRecipeVisibility())) notFound();

  // Ekte brukervurderinger fra databasen. Null (Supabase ikke konfigurert) → eksempelvisningen.
  const liveRatings = await getLiveRecipeRatings(recipe.id);
  // Favorittknapp kun for innlogget bruker (null ellers).
  const favorite = await getFavoriteButtonState("recipe", slug);
  const view = liveRatings
    ? {
        ...recipe,
        rating:
          liveRatings.count > 0
            ? {
                average: liveRatings.average,
                count: liveRatings.count,
                distribution: liveRatings.distribution,
              }
            : undefined,
      }
    : recipe;

  return (
    <RecipeDetail
      recipe={view}
      chips={deriveLabels(view)}
      userRatings={liveRatings ? { slug: recipe.slug, ...liveRatings } : null}
      favorite={favorite ? { active: favorite.active } : null}
    />
  );
}
