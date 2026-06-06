import type { Metadata } from "next";
import { INGREDIENT_CATEGORY_LABELS_NB } from "@etisk-mat/domain";
import { Card, ScoreBar } from "@etisk-mat/ui";
import {
  environmentScore,
  ethicsScore,
  healthScore,
  hedonismScore,
  welfareScore,
} from "@etisk-mat/scoring";
import type { IngredientScoringInput } from "@etisk-mat/scoring";
import { aliasesFor, ingredients } from "@/data/ingredients";

export const metadata: Metadata = {
  title: "Ingredienser – Etisk Mat",
};

export default function IngredientsPage() {
  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold">Ingredienser</h1>
        <p className="text-gray-600">
          Fem eksempelingredienser. Skårene under er eksempeldata og ikke reelle vurderinger.
        </p>
      </header>

      <div className="grid gap-6 md:grid-cols-2">
        {ingredients.map((ingredient) => {
          const input: IngredientScoringInput = { ingredient, evidence: [] };
          const scores = [
            healthScore(input),
            environmentScore(input),
            welfareScore(input),
            ethicsScore(input),
            hedonismScore(input),
          ];
          const aliases = aliasesFor(ingredient.id);
          return (
            <Card key={ingredient.id} title={ingredient.canonicalName}>
              <div className="space-y-3">
                <p className="text-sm text-gray-500">
                  {INGREDIENT_CATEGORY_LABELS_NB[ingredient.category]}
                  {ingredient.densityGramPerMl ? ` · ${ingredient.densityGramPerMl} g/ml` : ""}
                </p>
                {ingredient.description ? (
                  <p className="text-sm text-gray-700">{ingredient.description}</p>
                ) : null}
                {aliases.length > 0 ? (
                  <p className="text-xs text-gray-500">
                    Alias: {aliases.map((alias) => alias.alias).join(", ")}
                  </p>
                ) : null}
                <div className="space-y-3 rounded-lg bg-gray-50 p-4">
                  {scores.map((score) => (
                    <ScoreBar key={`${ingredient.id}-${score.dimension}`} score={score} />
                  ))}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
