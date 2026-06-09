import Link from "next/link";
import type { Metadata } from "next";
import type { RecipeIngredient } from "@etisk-mat/domain";
import { Card, ScoreBar } from "@etisk-mat/ui";
import { scoreRecipe } from "@etisk-mat/scoring";
import type { NutrientUnit, EnergyUnit, ResolvedRecipeIngredient } from "@etisk-mat/scoring";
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

/** Ingredienslinje i designsystemets stil. */
function IngredientLines({
  items,
  nameFor,
}: {
  items: RecipeIngredient[];
  nameFor: (ingredientId: string) => string;
}) {
  return (
    <div>
      {items.map((item, index) => (
        <div className="em-ingline" key={`${item.ingredientId}-${index}`}>
          <span className="em-ingline__q">
            {item.displayQuantity} {item.displayUnit}
          </span>
          <span className="em-ingline__n">
            {lowerFirst(nameFor(item.ingredientId))}
            {item.note ? ` (${item.note})` : ""}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Faktabasert næringspanel: kildebelagte per-porsjon-tall fra Matvaretabellen. */
function FactualNutritionSection() {
  const recipe = sourcedDemoRecipe;
  const nutrition = sourcedNutritionPerServing;
  const energy = energyLabel();
  const retrievedAt = sourcedNutritionSource?.retrievedAt?.slice(0, 10);

  return (
    <section className="space-y-4">
      <div className="em-sechead">
        <h2>Faktabasert næringsinnhold</h2>
      </div>
      <p className="em-muted" style={{ maxWidth: "44em", lineHeight: 1.55 }}>
        Et første eksempel der per-porsjon-tallene ikke er oppdiktet, men beregnet fra{" "}
        <strong>Matvaretabellen</strong> – en menneskelig godkjent kilde for ernæring. Selve
        oppskriften er demodata; næringstallene er kildebelagte.
      </p>

      <Card title={recipe.title}>
        <div className="space-y-4">
          {recipe.description ? <p className="em-muted">{recipe.description}</p> : null}
          <p className="em-faint" style={{ fontSize: 13 }}>
            {recipe.servings} porsjoner
          </p>

          <div>
            <div className="em-eyebrow" style={{ marginBottom: 6 }}>
              Ingredienser
            </div>
            <IngredientLines items={recipe.ingredients} nameFor={sourcedIngredientName} />
          </div>

          <div>
            <div className="flex items-center justify-between" style={{ marginBottom: 8 }}>
              <div className="em-eyebrow">Næringsinnhold per porsjon</div>
              <span className="em-chip em-chip--data">Kildebelagt – Matvaretabellen</span>
            </div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
              <tbody>
                {energy ? (
                  <tr style={{ borderBottom: "1px solid var(--em-line)" }}>
                    <td style={{ padding: "9px 0", fontWeight: 600 }}>Energi</td>
                    <td className="em-mono" style={{ padding: "9px 0", textAlign: "right", fontWeight: 600 }}>
                      {energy}
                    </td>
                  </tr>
                ) : null}
                {NUTRIENT_ROWS.map((row) => {
                  const entry = nutrition.nutrientsPerServing[row.unit];
                  if (!entry) return null;
                  return (
                    <tr key={row.unit} style={{ borderBottom: "1px solid var(--em-line)" }}>
                      <td
                        style={{
                          padding: "9px 0",
                          paddingLeft: row.indent ? 14 : 0,
                          fontWeight: row.indent ? 400 : 600,
                          color: row.indent ? "var(--em-ink-2)" : undefined,
                        }}
                      >
                        {row.label}
                      </td>
                      <td className="em-mono" style={{ padding: "9px 0", textAlign: "right", fontWeight: 600 }}>
                        {grams(entry.gramsPerServing)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="em-faint" style={{ fontSize: 12, lineHeight: 1.5 }}>
            Kilde: Matvaretabellen (godkjent kun for ernæring)
            {retrievedAt ? `, hentet ${retrievedAt}` : ""}. Per-porsjon-mengdene er beregnet fra
            næringsverdier per 100 g, vektet etter masse og delt på antall porsjoner. Foreløpig og
            ikke validert. Oppskriften selv er eksempeldata.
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
        <h1 className="em-display" style={{ fontSize: 30, fontWeight: 600, letterSpacing: "-0.02em" }}>
          Oppskrifter
        </h1>
        <p className="em-muted" style={{ maxWidth: "44em", lineHeight: 1.55 }}>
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
                {recipe.description ? <p className="em-muted">{recipe.description}</p> : null}
                <p className="em-faint" style={{ fontSize: 13 }}>
                  {recipe.servings} porsjoner
                </p>

                <div>
                  <div className="em-eyebrow" style={{ marginBottom: 6 }}>
                    Ingredienser
                  </div>
                  <IngredientLines items={recipe.ingredients} nameFor={nameOf} />
                </div>

                <div>
                  <div className="em-eyebrow" style={{ marginBottom: 6 }}>
                    Fremgangsmåte
                  </div>
                  <ol
                    style={{
                      margin: 0,
                      paddingLeft: 18,
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                      fontSize: 14,
                      lineHeight: 1.5,
                      color: "var(--em-ink-2)",
                    }}
                  >
                    {recipe.steps.map((step, index) => (
                      <li key={`${recipe.id}-step-${index}`}>{step}</li>
                    ))}
                  </ol>
                </div>

                <div
                  className="space-y-3"
                  style={{
                    background: "var(--em-surface-sunken)",
                    borderRadius: "var(--em-r-md)",
                    padding: 14,
                  }}
                >
                  <div className="flex items-center justify-between">
                    <div className="em-eyebrow">Skårer</div>
                    <span className="em-chip em-chip--warn">Eksempeldata</span>
                  </div>
                  {scores.map((score) => (
                    <ScoreBar key={`${recipe.id}-${score.dimension}`} score={score} />
                  ))}
                </div>

                <p className="em-faint" style={{ fontSize: 12 }}>
                  Kilde: {recipe.source.title}
                  {recipe.source.notes ? ` — ${recipe.source.notes}` : ""}
                </p>

                <Link href={`/recipes/${recipe.slug}/cook`} className="em-btn em-btn--primary em-btn--sm">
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
