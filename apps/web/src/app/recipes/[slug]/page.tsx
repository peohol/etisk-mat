import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { SourceLike } from "@etisk-mat/ui";
import { deriveLabels, recipeViewBySlug, recipeViews } from "@/lib/recipe-data";
import { RecipeDetail } from "@/components/RecipeDetail";

export function generateStaticParams() {
  return recipeViews.map((recipe) => ({ slug: recipe.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const recipe = recipeViewBySlug(slug);
  return { title: recipe ? `${recipe.title} – Etisk Mat` : "Oppskrift – Etisk Mat" };
}

export default async function RecipeDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const recipe = recipeViewBySlug(slug);
  if (!recipe) notFound();

  const sources: SourceLike[] = [recipe.source];
  if (recipe.nutritionSource) sources.push(recipe.nutritionSource);
  for (const envSource of recipe.environmentSources) sources.push(envSource);
  if (recipe.priceSource) sources.push(recipe.priceSource);

  return <RecipeDetail recipe={recipe} chips={deriveLabels(recipe)} sources={sources} />;
}
