import Link from "next/link";
import type { Metadata } from "next";
import type { RecipeIngredient } from "@etisk-mat/domain";
import { Card, ScoreBar } from "@etisk-mat/ui";
import { scoreRecipe } from "@etisk-mat/scoring";
import type {
  NutrientUnit,
  EnergyUnit,
  ResolvedRecipeIngredient,
} from "@etisk-mat/scoring";
import { recipes } from "@/data/recipes";
import { ingredients } from "@/data/ingredients";
import { lowerFirst } from "@/lib/text";
import {
  sourcedDemoRecipe,
  sourcedIngredientName,
  sourcedNutritionPerServing,
  sourcedNutritionSource,
} from "@/data/factual-nutrition";

export const metadata: Metadata = {
  title: "Oppskrifter – Etisk Mat",
};

/** Visningsetiketter for næringsstoffene, i rekkefølgen et norsk næringsinnhold vanligvis listes. */
const NUTRIENT_ROWS: { unit: NutrientUnit; label: string; indent?: boolean }[] = [
  { unit: "g_protein", label: "Protein" },
  { unit: "g_fat", label: "Fett" },
  { unit: "g_saturated_fat", label: "hvorav mettet", indent: true },
  { unit: "g_carbohydrate", label: "Karbohydrat" },
  { unit: "g_sugar", label: "hvorav sukkerarter", indent: true },
  { unit: "g_fiber", label: "Kostfiber" },
  { unit: "g_salt", label: "Salt" },
];

/** Avrunder gram til én desimal for visning. */
function grams(value: number): string {
  return `${value.toFixed(1)} g`;
}

/** Per-porsjon-energi (kcal) avrundet til nærmeste hele tall, hvis tilgjengelig. */
function energyLabel(): string | null {
  const kcal = sourcedNutritionPerServing.energyPerServing["kcal" satisfies EnergyUnit];
  const kJ = sourcedNutritionPerServing.energyPerServing["kJ" satisfies EnergyUnit];
  const parts: string[] = [];
  if (kcal) parts.push(`${Math.round(kcal.amountPerServing)} kcal`);
  if (kJ) parts.push(`${Math.round(kJ.amountPerServing)} kJ`);
  return parts.length > 0 ? parts.join(" / ") : null;
}

/** Faktabasert næringspanel: kildebelagte per-porsjon-tall fra Matvaretabellen. */
function FactualNutritionSection() {
  const recipe = sourcedDemoRecipe;
  const nutrition = sourcedNutritionPerServing;
  const energy = energyLabel();
  const retrievedAt = sourcedNutritionSource?.retrievedAt?.slice(0, 10);

  return (
    <section className="space-y-4">
      <header className="space-y-2">
        <h2 className="text-2xl font-semibold">Faktabasert næringsinnhold</h2>
        <p className="text-gray-600">
          Et første eksempel der per-porsjon-tallene ikke er oppdiktet, men beregnet fra{" "}
          <strong>Matvaretabellen</strong> – en menneskelig godkjent kilde for ernæring. Selve
          oppskriften er demodata; næringstallene er kildebelagte.
        </p>
      </header>

      <Card title={recipe.title}>
        <div className="space-y-4">
          {recipe.description ? <p className="text-gray-600">{recipe.description}</p> : null}
          <p className="text-sm text-gray-500">{recipe.servings} porsjoner</p>

          <div>
            <h4 className="mb-1 font-medium">Ingredienser</h4>
            <ul className="list-inside list-disc text-sm text-gray-700">
              {recipe.ingredients.map((item, index) => (
                <li key={`${recipe.id}-${item.ingredientId}-${index}`}>
                  {item.displayQuantity} {item.displayUnit} {lowerFirst(sourcedIngredientName(item.ingredientId))}
                  {item.note ? ` (${item.note})` : ""}
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2 rounded-lg bg-emerald-50 p-4">
            <div className="flex items-center justify-between">
              <h4 className="font-medium text-emerald-900">Næringsinnhold per porsjon</h4>
              <span className="text-xs text-emerald-700">Kildebelagt – Matvaretabellen</span>
            </div>
            <table className="w-full text-sm text-emerald-950">
              <tbody>
                {energy ? (
                  <tr className="border-b border-emerald-100">
                    <td className="py-1 font-medium">Energi</td>
                    <td className="py-1 text-right tabular-nums">{energy}</td>
                  </tr>
                ) : null}
                {NUTRIENT_ROWS.map((row) => {
                  const entry = nutrition.nutrientsPerServing[row.unit];
                  if (!entry) return null;
                  return (
                    <tr key={row.unit} className="border-b border-emerald-100 last:border-0">
                      <td className={`py-1 ${row.indent ? "pl-4 text-emerald-800" : "font-medium"}`}>
                        {row.label}
                      </td>
                      <td className="py-1 text-right tabular-nums">{grams(entry.gramsPerServing)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="text-xs text-gray-500">
            Kilde: Matvaretabellen (godkjent kun for ernæring){retrievedAt ? `, hentet ${retrievedAt}` : ""}.
            Per-porsjon-mengdene er beregnet fra næringsverdier per 100 g, vektet etter masse og delt
            på antall porsjoner. Foreløpig og ikke validert. Oppskriften selv er eksempeldata.
          </p>
        </div>
      </Card>
    </section>
  );
}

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
    <div className="space-y-12">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold">Oppskrifter</h1>
        <p className="text-gray-600">
          To eksempeloppskrifter som demonstrerer datamodellen. Skårene er eksempeldata og ikke
          reelle vurderinger. Lenger ned vises et første <strong>faktabasert</strong> næringspanel
          med kildebelagte tall.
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
                        {item.displayQuantity} {item.displayUnit} {lowerFirst(nameOf(item.ingredientId))}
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

                <Link
                  href={`/recipes/${recipe.slug}/cook`}
                  className="inline-block rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
                >
                  ▶ Start veiledet matlaging
                </Link>
              </div>
            </Card>
          );
        })}
      </div>

      <FactualNutritionSection />
    </div>
  );
}
