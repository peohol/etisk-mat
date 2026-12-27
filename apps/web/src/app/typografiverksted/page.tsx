import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadVisibleRecipeListItems } from "@/lib/recipe-visibility";
import { Workshop } from "./Workshop";

export const metadata: Metadata = {
  title: "Typografiverksted – Etisk mat",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** Verkstedet er bare til forhåndsvisningen, og skal aldri være med i produksjon. */
export default async function WorkshopPage() {
  if (process.env.VERCEL_ENV === "production") notFound();
  const items = await loadVisibleRecipeListItems();
  // Oppskrifter med bilde og lang tittel først: de setter typografien på størst prøve.
  const recipes = items
    .map(({ slug, title, imageUrl }) => ({ slug, title, hasImage: Boolean(imageUrl) }))
    .sort((a, b) => Number(b.hasImage) - Number(a.hasImage) || b.title.length - a.title.length)
    .map(({ slug, title }) => ({ slug, title }));
  return <Workshop recipes={recipes} />;
}
