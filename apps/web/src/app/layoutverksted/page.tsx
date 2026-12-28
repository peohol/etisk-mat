import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadVisibleRecipeViews } from "@/lib/recipe-visibility";
import { Workshop } from "./Workshop";

export const metadata: Metadata = {
  title: "Layoutverksted – Etisk mat",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** Verkstedet er bare til forhåndsvisningen, og skal aldri være med i produksjon. */
export default async function WorkshopPage() {
  if (process.env.VERCEL_ENV === "production") notFound();
  const recipes = (await loadVisibleRecipeViews())
    .map(({ slug, title, ingredients }) => ({ slug, title, ingredientCount: ingredients.length }))
    .sort((a, b) => b.ingredientCount - a.ingredientCount);
  return <Workshop recipes={recipes} />;
}
