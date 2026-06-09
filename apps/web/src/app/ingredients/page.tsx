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
          {result.ingredients.length} ingrediens
          {result.ingredients.length === 1 ? "" : "er"} hentet direkte fra databasen – kildebelagte
          data fra Matvaretabellen, ikke eksempeldata.
        </p>
      </header>

      {result.ingredients.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-gray-50 p-5 text-gray-700">
          <p className="text-sm">Databasen er tilkoblet, men inneholder ingen ingredienser ennå.</p>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {result.ingredients.map((ingredient) => (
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
                <p className="text-xs text-gray-400">
                  {ingredient.evidenceIds.length} næringsbevis knyttet til ingrediensen.
                </p>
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
