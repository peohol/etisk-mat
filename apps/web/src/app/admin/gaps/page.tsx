import type { Metadata } from "next";
import Link from "next/link";
import type { IngredientGapDimension } from "@etisk-mat/domain";
import { computeIngredientGaps } from "@/data/ingredient-gaps";
import { loadIngredientGapHints } from "@/lib/supabase/ingredient-gap-hint";
import { EmptyState, PageHeader, Pill } from "../_components/admin-ui";

export const metadata: Metadata = {
  title: "Mangler (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Beregner hull + leser hint per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

const DIMENSION_LABELS: Record<IngredientGapDimension, string> = {
  nutrition: "Næring",
  environment: "Miljø",
  welfare: "Dyrevelferd",
  price: "Pris",
};

function hintKey(ingredientId: string, dimension: string): string {
  return `${ingredientId}::${dimension}`;
}

export default async function AdminGapsPage() {
  const [gaps, hints] = await Promise.all([computeIngredientGaps(), loadIngredientGapHints()]);
  const hintByKey = new Map(hints.map((hint) => [hintKey(hint.ingredientId, hint.dimension), hint]));

  // Per ingrediens: de manglende dimensjonene som IKKE er skjult (dismissed). Dekkede dimensjoner er
  // allerede utenfor `gaps`; håndterte faller av av seg selv.
  const rows = gaps
    .map((gap) => ({
      ...gap,
      dimensions: gap.missing
        .map((dimension) => ({
          dimension,
          hint: hintByKey.get(hintKey(gap.ingredientId, dimension)),
        }))
        .filter((entry) => entry.hint?.status !== "dismissed"),
    }))
    .filter((gap) => gap.dimensions.length > 0);

  const totalGaps = rows.reduce((sum, row) => sum + row.dimensions.length, 0);
  const awaitingAgent = rows.reduce(
    (sum, row) => sum + row.dimensions.filter((d) => d.hint?.status === "submitted").length,
    0,
  );

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <PageHeader
        title="Mangler"
        lede="Ingrediensene under mangler data på én eller flere dimensjoner (næring, miljø, dyrevelferd eller pris). Lista oppdaterer seg selv – så snart dataen finnes, faller ingrediensen av. Trykk på en dimensjon for å gå til ingrediensen og legge inn en kommentar eller kilde som sendes til agentene."
      />

      {rows.length === 0 ? (
        <div className="mt-8">
          <EmptyState>Ingen kjente mangler akkurat nå.</EmptyState>
        </div>
      ) : (
        <div className="mt-6">
          <p className="text-sm text-gray-600">
            {totalGaps} mangel(er) på {rows.length} ingrediens(er)
            {awaitingAgent > 0 ? ` · ${awaitingAgent} sendt til agent` : ""}.
          </p>
          <div className="mt-4 flex flex-col gap-3">
            {rows.map((row) => (
              <div key={row.ingredientId} className="em-card em-card--pad">
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <Link
                    href={`/ingredienser/${row.slug}`}
                    style={{ fontWeight: 600, fontSize: 15, textDecoration: "none", color: "inherit" }}
                  >
                    {row.name}
                  </Link>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {row.dimensions.map(({ dimension, hint }) => (
                      <Link
                        key={dimension}
                        href={`/ingredienser/${row.slug}#gap-${dimension}`}
                        className="em-chip em-chip--neutral"
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          textDecoration: "none",
                          color: "inherit",
                        }}
                        title="Åpne ingrediensen og legg inn kommentar/kilde"
                      >
                        {DIMENSION_LABELS[dimension]}
                        {hint?.status === "submitted" ? (
                          <Pill tone="info">Sendt til agent</Pill>
                        ) : (
                          <Pill tone="warning">Mangler</Pill>
                        )}
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </main>
  );
}
