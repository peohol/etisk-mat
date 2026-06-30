import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { deriveLabels, publishedRecipeViewBySlug, publishedRecipes } from "@/lib/recipe-data";
import { resolveGuidedSteps } from "@/lib/guided-steps";
import { isRecipeSlugVisible, loadRecipeVisibility } from "@/lib/recipe-visibility";
import { getFavoriteButtonState } from "@/lib/favorites/favorites";
import { getLiveRecipeRatings } from "@/lib/ratings/live-ratings";
import { getLiveLineSubstitutions } from "@/lib/substitutions/live-substitutions";
import { withLineSubstitutions } from "@/data/recipe-substitutions";
import { RecipeDetail } from "@/components/RecipeDetail";
import { loadPreferences } from "@/app/konto/preferences-actions";
import type { PersistedPreferences } from "@/lib/preferences/types";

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

export default async function RecipeDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const recipe = await publishedRecipeViewBySlug(slug);
  if (!recipe) notFound();

  // Skjulte/slettede oppskrifter (admin-overlegg, ADR 0085) er ikke offentlig tilgjengelige.
  if (!isRecipeSlugVisible(slug, await loadRecipeVisibility())) notFound();

  // Strukturerte steg (ADR 0026/0104): autoritative lagrede steg når de finnes, ellers deterministisk
  // utledet – så visningen kan gruppere Forberedelser/Tilbereding og vise utstyr per steg.
  const rawRecipe = (await publishedRecipes()).find((candidate) => candidate.slug === slug);
  const guidedSteps = rawRecipe ? resolveGuidedSteps(rawRecipe) : undefined;

  // Ekte brukervurderinger fra databasen. Null (Supabase ikke konfigurert) → eksempelvisningen.
  const liveRatings = await getLiveRecipeRatings(recipe.id);
  // Favorittknapp kun for innlogget bruker (null ellers).
  const favorite = await getFavoriteButtonState("recipe", slug);
  const viewWithRating = liveRatings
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

  // Ekte linjenivå-substitusjoner fra databasen (ADR 0124). Når de finnes, erstatter de eksempel-
  // substitusjonene i den innbakte visningen; ellers beholdes eksempelet. Per forespørsel.
  const liveSubstitutions = await getLiveLineSubstitutions(recipe.id);
  const view = liveSubstitutions
    ? {
        ...viewWithRating,
        ingredients: withLineSubstitutions(viewWithRating.ingredients, liveSubstitutions),
      }
    : viewWithRating;

  // Innlogget brukers serverlagrede preferanser (null → klienten bruker localStorage). Brukes for å
  // anvende et ev. standard kcal-mål («Bruk som standard» i søket) automatisk på oppskriften.
  const userPrefs = await loadPreferences();
  const isLoggedIn = userPrefs !== null;
  const serverInitial: PersistedPreferences | null = userPrefs
    ? {
        pantryIngredientIds: userPrefs.pantryIngredientIds,
        ingredients: userPrefs.ingredients,
        recipeFilters: userPrefs.recipeFilters,
      }
    : null;

  return (
    <RecipeDetail
      recipe={view}
      chips={deriveLabels(view)}
      userRatings={liveRatings ? { slug: recipe.slug, ...liveRatings } : null}
      favorite={favorite ? { active: favorite.active } : null}
      guidedSteps={guidedSteps}
      isLoggedIn={isLoggedIn}
      serverInitial={serverInitial}
    />
  );
}
