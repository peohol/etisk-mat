import Link from "next/link";
import type { Metadata } from "next";
import { INGREDIENT_CATEGORY_LABELS_NB } from "@etisk-mat/domain";
import type { Ingredient } from "@etisk-mat/domain";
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
import { getLiveIngredients } from "@/data/live-ingredients";

export const metadata: Metadata = {
  title: "Ingredienser – Etisk Mat",
};

// Les fra databasen ved hver forespørsel (ikke ved bygg), slik at innholdet er ferskt.
export const dynamic = "force-dynamic";

const STATUS_LABELS_NB: Record<Ingredient["status"], string> = {
  draft: "Utkast",
  needs_review: "Til vurdering",
  published: "Publisert",
};

/** Næringsstoff (per 100 g) som vises, i rekkefølge og med norske etiketter. `g`-makroer i gram. */
const NUTRITION_GRAM_ROWS: { unit: string; label: string; indent?: boolean }[] = [
  { unit: "g_protein", label: "Protein" },
  { unit: "g_fat", label: "Fett" },
  { unit: "g_saturated_fat", label: "hvorav mettet", indent: true },
  { unit: "g_carbohydrate", label: "Karbohydrat" },
  { unit: "g_sugar", label: "hvorav sukkerarter", indent: true },
  { unit: "g_fiber", label: "Kostfiber" },
  { unit: "g_salt", label: "Salt" },
];

/** Tall med inntil én desimal, uten unødvendig etterfølgende null (f.eks. 8 g, 1,2 g). */
function grams(value: number): string {
  return `${Number(value.toFixed(1)).toLocaleString("nb-NO")} g`;
}

/** Liten næringstabell per 100 g fra databasens `health`-bevis. Tom hvis ingen tall finnes. */
function NutritionPer100gTable({ nutrition }: { nutrition: Record<string, number | undefined> }) {
  const energy = nutrition.kcal;
  const gramRows = NUTRITION_GRAM_ROWS.filter((row) => nutrition[row.unit] !== undefined);
  if (energy === undefined && gramRows.length === 0) return null;

  return (
    <div className="space-y-1 rounded-lg bg-emerald-50 p-3">
      <p className="text-xs font-medium text-emerald-800">Næringsinnhold per 100 g</p>
      <table className="w-full text-sm text-emerald-950">
        <tbody>
          {energy !== undefined ? (
            <tr className="border-b border-emerald-100">
              <td className="py-0.5 font-medium">Energi</td>
              <td className="py-0.5 text-right tabular-nums">{Math.round(energy)} kcal</td>
            </tr>
          ) : null}
          {gramRows.map((row) => (
            <tr key={row.unit} className="border-b border-emerald-100 last:border-0">
              <td className={`py-0.5 ${row.indent ? "pl-3 text-emerald-800" : "font-medium"}`}>
                {row.label}
              </td>
              <td className="py-0.5 text-right tabular-nums">{grams(nutrition[row.unit] as number)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Live-seksjon: ingredienser lest fra Supabase. Viser tydelig melding når DB ikke er konfigurert. */
async function LiveIngredientsSection() {
  const result = await getLiveIngredients();

  if (result.status === "not_configured") {
    return (
      <section className="space-y-3">
        <h2 className="text-2xl font-semibold">Fra databasen</h2>
        <div className="rounded-xl border border-sky-200 bg-sky-50 p-5 text-sky-900">
          <p className="text-sm">
            Live-databasen er ikke konfigurert i dette miljøet. Når Supabase-nøklene er satt (f.eks.
            ved publisering), vises de lagrede, kildebelagte ingrediensene her – hentet direkte fra
            databasen.
          </p>
        </div>
      </section>
    );
  }

  if (result.status === "error") {
    return (
      <section className="space-y-3">
        <h2 className="text-2xl font-semibold">Fra databasen</h2>
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-900">
          <p className="text-sm font-medium">Kunne ikke hente ingredienser fra databasen akkurat nå.</p>
          <p className="mt-1 text-xs text-red-700">Prøv igjen senere.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <header className="space-y-2">
        <h2 className="text-2xl font-semibold">Fra databasen</h2>
        <p className="text-gray-600">
          {result.items.length} ingrediens
          {result.items.length === 1 ? "" : "er"} hentet direkte fra databasen – kildebelagte data
          fra Matvaretabellen, ikke eksempeldata.
        </p>
      </header>

      {result.items.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-gray-50 p-5 text-gray-700">
          <p className="text-sm">Databasen er tilkoblet, men inneholder ingen ingredienser ennå.</p>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {result.items.map(({ ingredient, nutrition }) => (
            <Card key={ingredient.id} title={ingredient.canonicalName}>
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-gray-500">
                    {INGREDIENT_CATEGORY_LABELS_NB[ingredient.category]}
                    {ingredient.densityGramPerMl ? ` · ${ingredient.densityGramPerMl} g/ml` : ""}
                  </span>
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                    {STATUS_LABELS_NB[ingredient.status]}
                  </span>
                </div>
                {ingredient.description ? (
                  <p className="text-sm text-gray-700">{ingredient.description}</p>
                ) : null}
                <NutritionPer100gTable nutrition={nutrition} />
                <div className="flex items-center justify-between">
                  <p className="text-xs text-gray-400">
                    Kilde: Matvaretabellen · {ingredient.evidenceIds.length} næringsbevis.
                  </p>
                  <Link
                    href={`/ingredients/${ingredient.slug}`}
                    className="text-xs font-medium text-emerald-700 hover:text-emerald-900"
                  >
                    Se kilde og detaljer →
                  </Link>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}

/** Eksempelseksjon: de opprinnelige eksempelingrediensene med eksempel-skårer. */
function ExampleIngredientsSection() {
  return (
    <section className="space-y-4">
      <header className="space-y-2">
        <h2 className="text-2xl font-semibold">Eksempelingredienser</h2>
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
    </section>
  );
}

export default function IngredientsPage() {
  return (
    <div className="space-y-12">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold">Ingredienser</h1>
        <p className="text-gray-600">
          Kildebelagte ingredienser fra databasen vises øverst. Eksempelingrediensene med
          eksempel-skårer vises under.
        </p>
      </header>

      <LiveIngredientsSection />
      <ExampleIngredientsSection />
    </div>
  );
}
