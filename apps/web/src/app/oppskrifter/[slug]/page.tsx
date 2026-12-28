import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { deriveLabels, publishedRecipeViewBySlug, publishedRecipes } from "@/lib/recipe-data";
import { resolveGuidedSteps } from "@/lib/guided-steps";
import { isRecipeSlugVisible, loadRecipeVisibility } from "@/lib/recipe-visibility";
import { getFavoriteButtonState } from "@/lib/favorites/favorites";
import { getLiveRecipeRatings } from "@/lib/ratings/live-ratings";
import { getLiveLineSubstitutions } from "@/lib/substitutions/live-substitutions";
import { withLineSubstitutions } from "@/data/recipe-substitutions";
import {
  resolveGlobalSubstitutions,
  withGlobalSubstitutions,
} from "@/lib/preferences/global-substitutions";
import { loadIngredientNames } from "@/data/ingredient-catalogue";
import { RecipeDetail } from "@/components/RecipeDetail";
import { EntityImageAdmin } from "@/components/entity-image/EntityImageAdmin";
import { buildRecipeAdminData } from "@/lib/recipe-admin-data";
import { loadEntityImageView } from "@/lib/supabase/entity-image";
import { isCurrentUserAdmin } from "@/lib/supabase/admin-auth";
import { loadPreferences } from "@/app/konto/preferences-actions";
import { PLANNING_DAYS, todayInNorway } from "@/lib/meal-calendar/dates";
import { loadPlannedDishes } from "@/lib/meal-calendar/server";
import { toServerPreferences } from "@/lib/preferences/types";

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
  // Admin slipper gjennom for SKJULTE oppskrifter (ADR 0152) – for å kunne se, redigere og vise dem
  // igjen direkte fra siden. Permanent slettede er borte for alle.
  const isAdmin = await isCurrentUserAdmin();
  const visibility = await loadRecipeVisibility();
  if (visibility.deleted.has(slug)) notFound();
  if (!isRecipeSlugVisible(slug, visibility) && !isAdmin) notFound();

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
  const serverInitial = toServerPreferences(userPrefs);

  // Anvend brukerens GLOBALE bytteregler (ADR 0045/0146) på oppskriftens linjer – brukervalg, ikke
  // kildebelagt (endrer ikke skår). Navn løst mot katalogen. No-op uten regler / for anonyme.
  const globalByLine = resolveGlobalSubstitutions(
    view.ingredients,
    userPrefs?.ingredients.substitutions,
    await loadIngredientNames(),
  );
  const viewWithGlobal =
    globalByLine.size > 0
      ? { ...view, ingredients: withGlobalSubstitutions(view.ingredients, globalByLine) }
      : view;

  // Oppskriftens bilde (ADR 0150) + admin-modul for å legge inn/bytte/fjerne det direkte på siden
  // (samme embedded mønster som «fyll hull»-modulen på ingredienssiden). Kun admin ser modulen.
  const image = await loadEntityImageView("recipe", recipe.id);
  const imageEditor = isAdmin ? (
    <EntityImageAdmin
      entityType="recipe"
      entityId={recipe.id}
      slug={slug}
      entityName={recipe.title}
      hasImage={image !== null}
    />
  ) : null;

  // Admin-verktøyene (ADR 0152): redigering av alt innhold + skjul/vis/slett, direkte på siden.
  const admin = isAdmin && rawRecipe ? await buildRecipeAdminData(rawRecipe) : null;

  // Bare for innloggede, og bare når kalenderen er på.
  const today = todayInNorway();
  const plannedDishes = await loadPlannedDishes(today, PLANNING_DAYS);
  const calendar = plannedDishes && {
    today,
    planned: plannedDishes.map(({ date, recipeId }) => ({
      date,
      sameRecipe: recipeId === recipe.id,
    })),
  };

  return (
    <RecipeDetail
      recipe={viewWithGlobal}
      chips={deriveLabels(view)}
      userRatings={liveRatings ? { slug: recipe.slug, ...liveRatings } : null}
      favorite={favorite ? { active: favorite.active } : null}
      calendar={calendar}
      guidedSteps={guidedSteps}
      serverInitial={serverInitial}
      image={image}
      imageEditor={imageEditor}
      admin={admin}
    />
  );
}
