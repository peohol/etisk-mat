import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { Ingredient } from "@etisk-mat/domain";
import { buildGuidedSteps } from "@etisk-mat/scoring";
import { recipes } from "@/data/recipes";
import { ingredients } from "@/data/ingredients";
import { CookingMode } from "./CookingMode";

export const metadata: Metadata = {
  title: "Veiledet matlaging – Etisk Mat",
};

const ingredientsById: ReadonlyMap<string, Ingredient> = new Map(
  ingredients.map((ingredient) => [ingredient.id, ingredient]),
);

export default async function CookPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const recipe = recipes.find((candidate) => candidate.slug === slug);
  if (recipe === undefined) {
    notFound();
  }

  const steps = buildGuidedSteps({ recipe, ingredientsById });

  return <CookingMode recipeTitle={recipe.title} steps={steps} />;
}
