import Link from "next/link";
import type { Metadata } from "next";
import { INGREDIENT_CATEGORY_LABELS_NB } from "@etisk-mat/domain";
import type { Ingredient } from "@etisk-mat/domain";
import { Card } from "@etisk-mat/ui";
import { getLiveIngredientDetail } from "@/data/live-ingredients";

export const metadata: Metadata = {
  title: "Ingrediensdetalj – Etisk Mat",
};

// Les fra databasen ved hver forespørsel (ikke ved bygg).
export const dynamic = "force-dynamic";

const STATUS_LABELS_NB: Record<Ingredient["status"], string> = {
  draft: "Utkast",
  needs_review: "Til vurdering",
  published: "Publisert",
};

/** Norske etiketter for næringsenhetene som vises. */
const UNIT_LABELS_NB: Record<string, string> = {
  kcal: "Energi (kcal)",
  kJ: "Energi (kJ)",
  g_protein: "Protein",
  g_fat: "Fett",
  g_saturated_fat: "Mettet fett",
  g_carbohydrate: "Karbohydrat",
  g_sugar: "Sukkerarter",
  g_fiber: "Kostfiber",
  g_salt: "Salt",
};

/** Formatterer en verdi for visning: energi som heltall, gram-makroer med inntil én desimal. */
function formatValue(unit: string, value: number): string {
  if (unit === "kcal" || unit === "kJ") {
    return `${Math.round(value)} ${unit}`;
  }
  return `${Number(value.toFixed(1)).toLocaleString("nb-NO")} g`;
}

function BackLink() {
  return (
    <Link href="/ingredients" className="text-sm text-gray-500 hover:text-gray-800">
      ← Tilbake til ingredienser
    </Link>
  );
}

export default async function IngredientDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const result = await getLiveIngredientDetail(slug);

  if (result.status === "not_configured") {
    return (
      <div className="space-y-4">
        <BackLink />
        <div className="rounded-xl border border-sky-200 bg-sky-50 p-5 text-sky-900">
          <p className="text-sm">
            Live-databasen er ikke konfigurert i dette miljøet, så ingrediensdetaljer kan ikke vises
            her.
          </p>
        </div>
      </div>
    );
  }

  if (result.status === "not_found") {
    return (
      <div className="space-y-4">
        <BackLink />
        <div className="rounded-xl border border-gray-200 bg-gray-50 p-5 text-gray-700">
          <p className="text-sm">Fant ingen ingrediens med denne adressen.</p>
        </div>
      </div>
    );
  }

  if (result.status === "error") {
    return (
      <div className="space-y-4">
        <BackLink />
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-900">
          <p className="text-sm font-medium">Kunne ikke hente ingrediensen akkurat nå.</p>
          <p className="mt-1 text-xs text-red-700">Prøv igjen senere.</p>
        </div>
      </div>
    );
  }

  const { ingredient, evidence } = result.detail;

  return (
    <div className="space-y-6">
      <BackLink />

      <header className="space-y-2">
        <h1 className="text-3xl font-bold">{ingredient.canonicalName}</h1>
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
          <p className="max-w-2xl text-sm text-gray-700">{ingredient.description}</p>
        ) : null}
      </header>

      <Card title="Næringsinnhold per 100 g – med kilde">
        {evidence.length === 0 ? (
          <p className="text-sm text-gray-600">Ingen næringsbevis registrert for denne ingrediensen.</p>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              Hver verdi er et eget bevis (<code>EvidenceItem</code>) med kilde og et usikkerhetstall
              (confidence) mellom 0 og 1. Kildebelagte data fra Matvaretabellen.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 text-left text-gray-500">
                    <th className="py-2 pr-4 font-medium">Næringsstoff</th>
                    <th className="py-2 pr-4 font-medium">Per 100 g</th>
                    <th className="py-2 pr-4 font-medium">Confidence</th>
                    <th className="py-2 font-medium">Kilde</th>
                  </tr>
                </thead>
                <tbody>
                  {evidence.map((item) => (
                    <tr key={item.valueUnit} className="border-b border-gray-100 align-top">
                      <td className="py-2 pr-4 font-medium text-gray-800">
                        {UNIT_LABELS_NB[item.valueUnit] ?? item.valueUnit}
                      </td>
                      <td className="py-2 pr-4 tabular-nums text-gray-800">
                        {formatValue(item.valueUnit, item.value)}
                      </td>
                      <td className="py-2 pr-4 tabular-nums text-gray-600">
                        {item.confidence.toLocaleString("nb-NO")}
                      </td>
                      <td className="py-2 text-xs text-gray-500">{item.notes ?? item.claim}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
