import type { Metadata } from "next";
import type { RecipeIngredient } from "@etisk-mat/domain";
import { Card, ScoreBar } from "@etisk-mat/ui";
import { scoreRecipe } from "@etisk-mat/scoring";
import type { ResolvedRecipeIngredient } from "@etisk-mat/scoring";
import { recipes } from "@/data/recipes";
import { ingredients } from "@/data/ingredients";

export const metadata: Metadata = {
  title: "Oppskrifter – Etisk Mat",
};

function resolveIngredients(items: RecipeIngredient[]): ResolvedRecipeIngredient[] {
  return items.map((recipeIngredient) => {
    const ingredient = ingredients.find((i) => i.id === recipeIngredient.ingredientId);
    if (!ingredient) {
      throw new Error(`Ukjent ingrediens i eksempeldata: ${recipeIngredient.ingredientId}`);
    }
    return { recipeIngredient, ingredient, evidence: [] };
  });
}

function nameOf(ingredientId: string): string {
  return ingredients.find((i) => i.id === ingredientId)?.canonicalName ?? ingredientId;
}

export default function RecipesPage() {
  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold">Oppskrifter</h1>
        <p className="text-gray-600">
          To eksempeloppskrifter som demonstrerer datamodellen. Skårene er eksempeldata og ikke
          reelle vurderinger.
        </p>
      </header>

      <div className="grid gap-6">
        {recipes.map((recipe) => {
          const resolved = resolveIngredients(recipe.ingredients);
          const scores = scoreRecipe({ recipe, ingredients: resolved });
          return (
            <Card key={recipe.id} title={recipe.title}>
              <div className="space-y-4">
                {recipe.description ? <p className="text-gray-600">{recipe.description}</p> : null}
                <p className="text-sm text-gray-500">{recipe.servings} porsjoner</p>

                <div>
                  <h4 className="mb-1 font-medium">Ingredienser</h4>
                  <ul className="list-inside list-disc text-sm text-gray-700">
                    {recipe.ingredients.map((item, index) => (
                      <li key={`${recipe.id}-${item.ingredientId}-${index}`}>
                        {item.displayQuantity} {item.displayUnit} {nameOf(item.ingredientId)}
                        {item.note ? ` (${item.note})` : ""}
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h4 className="mb-1 font-medium">Fremgangsmåte</h4>
                  <ol className="list-inside list-decimal space-y-1 text-sm text-gray-700">
                    {recipe.steps.map((step, index) => (
                      <li key={`${recipe.id}-step-${index}`}>{step}</li>
                    ))}
                  </ol>
                </div>

                <div className="space-y-3 rounded-lg bg-gray-50 p-4">
                  <div className="flex items-center justify-between">
                    <h4 className="font-medium">Skårer</h4>
                    <span className="text-xs text-gray-500">
                      Eksempeldata – ikke reelle vurderinger
                    </span>
                  </div>
                  {scores.map((score) => (
                    <ScoreBar key={`${recipe.id}-${score.dimension}`} score={score} />
                  ))}
                </div>

                <p className="text-xs text-gray-500">
                  Kilde: {recipe.source.title}
                  {recipe.source.notes ? ` — ${recipe.source.notes}` : ""}
                </p>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
