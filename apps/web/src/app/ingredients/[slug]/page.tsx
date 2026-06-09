import Link from "next/link";
import { notFound } from "next/navigation";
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

const STATUS_CHIP: Record<Ingredient["status"], string> = {
  draft: "neutral",
  needs_review: "warn",
  published: "good",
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
    <Link href="/ingredients" className="em-linkbtn">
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
        <div className="em-caveat">
          <div>
            Live-databasen er ikke konfigurert i dette miljøet, så ingrediensdetaljer kan ikke vises
            her.
          </div>
        </div>
      </div>
    );
  }

  if (result.status === "not_found") {
    // Riktig HTTP 404 (rendrer not-found.tsx) i stedet for en 200-side for en ingrediens som ikke finnes.
    notFound();
  }

  if (result.status === "error") {
    return (
      <div className="space-y-4">
        <BackLink />
        <div className="em-caveat em-caveat--warn">
          <div>Kunne ikke hente ingrediensen akkurat nå. Prøv igjen senere.</div>
        </div>
      </div>
    );
  }

  const { ingredient, evidence } = result.detail;

  return (
    <div className="space-y-6">
      <BackLink />

      <header className="space-y-2">
        <h1 className="em-display" style={{ fontSize: 32, fontWeight: 600, letterSpacing: "-0.02em" }}>
          {ingredient.canonicalName}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <span className="em-faint" style={{ fontSize: 13 }}>
            {INGREDIENT_CATEGORY_LABELS_NB[ingredient.category]}
            {ingredient.densityGramPerMl ? ` · ${ingredient.densityGramPerMl} g/ml` : ""}
          </span>
          <span className={`em-chip em-chip--${STATUS_CHIP[ingredient.status]}`}>
            {STATUS_LABELS_NB[ingredient.status]}
          </span>
        </div>
        {ingredient.description ? (
          <p className="em-muted" style={{ maxWidth: "42em", lineHeight: 1.5 }}>
            {ingredient.description}
          </p>
        ) : null}
      </header>

      <Card title="Næringsinnhold per 100 g – med kilde">
        {evidence.length === 0 ? (
          <p className="em-muted">Ingen næringsbevis registrert for denne ingrediensen.</p>
        ) : (
          <div className="space-y-4">
            <p className="em-muted" style={{ fontSize: 13.5, lineHeight: 1.5 }}>
              Hver verdi er et eget bevis (<code className="em-mono">EvidenceItem</code>) med kilde og
              et usikkerhetstall (confidence) mellom 0 og 1. Kildebelagte data fra Matvaretabellen.
            </p>
            <div className="overflow-x-auto">
              <table style={{ width: "100%", fontSize: 13.5, borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--em-line-strong)" }}>
                    <th className="em-eyebrow" style={{ textAlign: "left", padding: "8px 16px 8px 0" }}>
                      Næringsstoff
                    </th>
                    <th className="em-eyebrow" style={{ textAlign: "left", padding: "8px 16px 8px 0" }}>
                      Per 100 g
                    </th>
                    <th className="em-eyebrow" style={{ textAlign: "left", padding: "8px 16px 8px 0" }}>
                      Confidence
                    </th>
                    <th className="em-eyebrow" style={{ textAlign: "left", padding: "8px 0" }}>
                      Kilde
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {evidence.map((item) => (
                    <tr
                      key={item.valueUnit}
                      style={{ borderBottom: "1px solid var(--em-line)", verticalAlign: "top" }}
                    >
                      <td style={{ padding: "8px 16px 8px 0", fontWeight: 600 }}>
                        {UNIT_LABELS_NB[item.valueUnit] ?? item.valueUnit}
                      </td>
                      <td className="em-mono" style={{ padding: "8px 16px 8px 0", fontWeight: 600 }}>
                        {formatValue(item.valueUnit, item.value)}
                      </td>
                      <td className="em-mono" style={{ padding: "8px 16px 8px 0", color: "var(--em-ink-2)" }}>
                        {item.confidence.toLocaleString("nb-NO")}
                      </td>
                      <td className="em-faint" style={{ padding: "8px 0", fontSize: 12 }}>
                        {item.notes ?? item.claim}
                      </td>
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
