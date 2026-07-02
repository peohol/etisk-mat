import type { MetadataRoute } from "next";
import { loadVisibleRecipeViews } from "@/lib/recipe-visibility";
import { loadPublishedIngredients } from "@/data/published-ingredients";

// Vercel setter `VERCEL_PROJECT_PRODUCTION_URL` til prod-domenet automatisk (speiler layout.tsx).
const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
const siteUrl = vercelHost ? `https://${vercelHost}` : "http://localhost:3000";

// Leser live fra Supabase (publiserte/synlige oppskrifter + ingredienser, admin-overlegg) – uten
// dette caches ruten statisk ved bygg, og en nylig godkjent/skjult/slettet oppskrift ville ikke
// reflekteres i sitemapet før neste deploy (Codex-P2 på #458).
export const dynamic = "force-dynamic";

const STATIC_ROUTES = [
  "",
  "/oppskrifter",
  "/ingredienser",
  "/sok",
  "/hva-kan-jeg-lage",
  "/allergener",
  "/metode",
  "/kilder",
  "/about",
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Begge kildene degraderer til tomme lister uten Supabase (fail-open, se recipe-visibility.ts/
  // published-ingredients.ts) – sitemapet inneholder da bare de statiske sidene.
  const [recipes, ingredients] = await Promise.all([
    loadVisibleRecipeViews(),
    loadPublishedIngredients(),
  ]);

  const staticEntries = STATIC_ROUTES.map((route) => ({
    url: `${siteUrl}${route}`,
  }));
  const recipeEntries = recipes.map((recipe) => ({
    url: `${siteUrl}/oppskrifter/${recipe.slug}`,
  }));
  const ingredientEntries = ingredients.map((ingredient) => ({
    url: `${siteUrl}/ingredienser/${ingredient.slug}`,
  }));

  return [...staticEntries, ...recipeEntries, ...ingredientEntries];
}
