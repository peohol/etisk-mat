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

const STATUS_CHIP: Record<Ingredient["status"], string> = {
  draft: "neutral",
  needs_review: "warn",
  published: "good",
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
    <div
      className="space-y-1"
      style={{ background: "var(--em-surface-sunken)", borderRadius: "var(--em-r-md)", padding: 12 }}
    >
      <div className="em-eyebrow">Næringsinnhold per 100 g</div>
      <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
        <tbody>
          {energy !== undefined ? (
            <tr style={{ borderBottom: "1px solid var(--em-line)" }}>
              <td style={{ padding: "3px 0", fontWeight: 600 }}>Energi</td>
              <td className="em-mono" style={{ padding: "3px 0", textAlign: "right", fontWeight: 600 }}>
                {Math.round(energy)} kcal
              </td>
            </tr>
          ) : null}
          {gramRows.map((row) => (
            <tr key={row.unit} style={{ borderBottom: "1px solid var(--em-line)" }}>
              <td
                style={{
                  padding: "3px 0",
                  paddingLeft: row.indent ? 12 : 0,
                  fontWeight: row.indent ? 400 : 600,
                  color: row.indent ? "var(--em-ink-2)" : undefined,
                }}
              >
                {row.label}
              </td>
              <td className="em-mono" style={{ padding: "3px 0", textAlign: "right", fontWeight: 600 }}>
                {grams(nutrition[row.unit] as number)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CategoryLine({ ingredient }: { ingredient: Ingredient }) {
  return (
    <span className="em-faint" style={{ fontSize: 13 }}>
      {INGREDIENT_CATEGORY_LABELS_NB[ingredient.category]}
      {ingredient.densityGramPerMl ? ` · ${ingredient.densityGramPerMl} g/ml` : ""}
    </span>
  );
}

/** Live-seksjon: ingredienser lest fra Supabase. Viser tydelig melding når DB ikke er konfigurert. */
async function LiveIngredientsSection() {
  const result = await getLiveIngredients();

  if (result.status === "not_configured") {
    return (
      <section className="space-y-3">
        <div className="em-sechead">
          <h2>Fra databasen</h2>
        </div>
        <div className="em-caveat">
          <div>
            Live-databasen er ikke konfigurert i dette miljøet. Når Supabase-nøklene er satt (f.eks.
            ved publisering), vises de lagrede, kildebelagte ingrediensene her – hentet direkte fra
            databasen.
          </div>
        </div>
      </section>
    );
  }

  if (result.status === "error") {
    return (
      <section className="space-y-3">
        <div className="em-sechead">
          <h2>Fra databasen</h2>
        </div>
        <div className="em-caveat em-caveat--warn">
          <div>Kunne ikke hente ingredienser fra databasen akkurat nå. Prøv igjen senere.</div>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div className="em-sechead">
        <h2>Fra databasen</h2>
      </div>
      <p className="em-muted">
        {result.items.length} ingrediens
        {result.items.length === 1 ? "" : "er"} hentet direkte fra databasen – kildebelagte data fra
        Matvaretabellen, ikke eksempeldata.
      </p>

      {result.items.length === 0 ? (
        <div className="em-caveat">
          <div>Databasen er tilkoblet, men inneholder ingen ingredienser ennå.</div>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {result.items.map(({ ingredient, nutrition }) => (
            <Card key={ingredient.id} title={ingredient.canonicalName}>
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <CategoryLine ingredient={ingredient} />
                  <span className={`em-chip em-chip--${STATUS_CHIP[ingredient.status]}`}>
                    {STATUS_LABELS_NB[ingredient.status]}
                  </span>
                </div>
                {ingredient.description ? <p className="em-muted">{ingredient.description}</p> : null}
                <NutritionPer100gTable nutrition={nutrition} />
                <div className="flex items-center justify-between">
                  <span className="em-faint" style={{ fontSize: 12 }}>
                    Kilde: Matvaretabellen · {ingredient.evidenceIds.length} næringsbevis.
                  </span>
                  <Link href={`/ingredients/${ingredient.slug}`} className="em-linkbtn">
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
      <div className="em-sechead">
        <h2>Eksempelingredienser</h2>
      </div>
      <p className="em-muted">
        Fem eksempelingredienser. Skårene under er eksempeldata og ikke reelle vurderinger.
      </p>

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
                <CategoryLine ingredient={ingredient} />
                {ingredient.description ? <p className="em-muted">{ingredient.description}</p> : null}
                {aliases.length > 0 ? (
                  <p className="em-faint" style={{ fontSize: 12 }}>
                    Alias: {aliases.map((alias) => alias.alias).join(", ")}
                  </p>
                ) : null}
                <div
                  className="space-y-3"
                  style={{
                    background: "var(--em-surface-sunken)",
                    borderRadius: "var(--em-r-md)",
                    padding: 14,
                  }}
                >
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
        <h1 className="em-display" style={{ fontSize: 30, fontWeight: 600, letterSpacing: "-0.02em" }}>
          Ingredienser
        </h1>
        <p className="em-muted" style={{ maxWidth: "44em", lineHeight: 1.55 }}>
          Kildebelagte ingredienser fra databasen vises øverst. Eksempelingrediensene med
          eksempel-skårer vises under.
        </p>
      </header>

      <LiveIngredientsSection />
      <ExampleIngredientsSection />
    </div>
  );
}
