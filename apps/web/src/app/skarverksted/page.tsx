import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { Score } from "@etisk-mat/domain";
import { DETAIL_DIMENSIONS, scoreState } from "@etisk-mat/ui";
import { loadVisibleRecipeListItems } from "@/lib/recipe-visibility";
import type { RecipeKind } from "./screens";
import { Workshop } from "./Workshop";

export const metadata: Metadata = {
  title: "Skårverksted – Etisk mat",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const UNEVEN = 40;

/** Hva slags skårer oppskriften har, så det er lett å finne gode, dårlige, varierte og ufullstendige. */
function kindOf(scores: readonly Score[]): RecipeKind {
  const states = DETAIL_DIMENSIONS.map((dimension) =>
    scoreState(scores.find((score) => score.dimension === dimension)),
  );
  if (states.some(({ kind }) => kind !== "scored")) return "weak";
  const values = states.map(({ value = 0 }) => value);
  if (Math.max(...values) - Math.min(...values) >= UNEVEN) return "uneven";
  if (states.some(({ band }) => band === "low")) return "low";
  return states.every(({ band }) => band === "high") ? "high" : "other";
}

/** Verkstedet er bare til forhåndsvisningen, og skal aldri være med i produksjon. */
export default async function WorkshopPage() {
  if (process.env.VERCEL_ENV === "production") notFound();
  const recipes = (await loadVisibleRecipeListItems())
    .map(({ slug, title, scores }) => ({ slug, title, kind: kindOf(scores) }))
    .sort((a, b) => a.title.localeCompare(b.title, "nb"));
  return <Workshop recipes={recipes} />;
}
