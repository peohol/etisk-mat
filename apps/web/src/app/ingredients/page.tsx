import Link from "next/link";
import type { Metadata } from "next";
import { INGREDIENT_CATEGORY_LABELS_NB } from "@etisk-mat/domain";
import type { Ingredient, IngredientCategory } from "@etisk-mat/domain";
import { CaveatBox, Icon } from "@etisk-mat/ui";
import { aliasesFor, ingredients } from "@/data/ingredients";
import { getLiveIngredients } from "@/data/live-ingredients";

export const metadata: Metadata = {
  title: "Ingredienser – Etisk Mat",
};

// Les fra databasen ved hver forespørsel (ikke ved bygg), slik at innholdet er ferskt.
export const dynamic = "force-dynamic";

const COVER_DOT: Record<"god" | "delvis" | "mangler", string> = {
  god: "var(--em-good)",
  delvis: "var(--em-warn-ink)",
  mangler: "var(--em-ink-3)",
};

function coverageOf(ingredient: Ingredient): "god" | "delvis" | "mangler" {
  return ingredient.evidenceIds.length > 0 ? "god" : "mangler";
}

function IngredientCardLink({ ingredient }: { ingredient: Ingredient }) {
  const aliases = aliasesFor(ingredient.id).map((alias) => alias.alias);
  return (
    <Link
      href={`/ingredients/${ingredient.slug}`}
      className="em-card em-card--pad"
      style={{ textDecoration: "none", color: "inherit", display: "flex", alignItems: "center", gap: 12 }}
    >
      <span
        className="em-legenddot"
        style={{ background: COVER_DOT[coverageOf(ingredient)], flexShrink: 0 }}
        title={`Dekning: ${coverageOf(ingredient)}`}
      />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600, fontSize: 15 }}>{ingredient.canonicalName}</div>
        <div className="em-faint" style={{ fontSize: 12 }}>
          {aliases.length > 0 ? aliases.join(", ") : INGREDIENT_CATEGORY_LABELS_NB[ingredient.category]}
        </div>
      </div>
      <Icon name="chevron" size={15} style={{ color: "var(--em-ink-3)" }} />
    </Link>
  );
}

function groupByCategory(list: Ingredient[]): [IngredientCategory, Ingredient[]][] {
  const byCategory = new Map<IngredientCategory, Ingredient[]>();
  for (const ingredient of list) {
    const items = byCategory.get(ingredient.category) ?? [];
    items.push(ingredient);
    byCategory.set(ingredient.category, items);
  }
  return [...byCategory.entries()];
}

async function LiveSection() {
  const result = await getLiveIngredients();
  if (result.status === "not_configured") {
    return (
      <section>
        <div className="em-eyebrow" style={{ marginBottom: 12 }}>
          Fra databasen
        </div>
        <CaveatBox>
          Live-databasen er ikke konfigurert i dette miljøet. Når Supabase-nøklene er satt, vises de
          lagrede, kildebelagte ingrediensene her – hentet direkte fra databasen.
        </CaveatBox>
      </section>
    );
  }
  if (result.status === "error") {
    return (
      <section>
        <div className="em-eyebrow" style={{ marginBottom: 12 }}>
          Fra databasen
        </div>
        <CaveatBox warn>Kunne ikke hente ingredienser fra databasen akkurat nå. Prøv igjen senere.</CaveatBox>
      </section>
    );
  }
  if (result.items.length === 0) {
    return (
      <section>
        <div className="em-eyebrow" style={{ marginBottom: 12 }}>
          Fra databasen
        </div>
        <CaveatBox>Databasen er tilkoblet, men inneholder ingen ingredienser ennå.</CaveatBox>
      </section>
    );
  }
  return (
    <section>
      <div className="em-eyebrow" style={{ marginBottom: 12 }}>
        Fra databasen · kildebelagt
      </div>
      <div className="emd-cards">
        {result.items.map(({ ingredient }) => (
          <IngredientCardLink key={ingredient.id} ingredient={ingredient} />
        ))}
      </div>
    </section>
  );
}

export default function IngredientsPage() {
  const groups = groupByCategory(ingredients);
  return (
    <div className="emd-page">
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">Ingredienser</h1>
          <p className="em-muted" style={{ fontSize: 14, marginTop: 6 }}>
            Kanoniske navn, næringsdata og datadekning per ingrediens. Eksempeldata.
          </p>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
        <LiveSection />
        {groups.map(([category, list]) => (
          <section key={category}>
            <div className="em-eyebrow" style={{ marginBottom: 12 }}>
              {INGREDIENT_CATEGORY_LABELS_NB[category]}
            </div>
            <div className="emd-cards">
              {list.map((ingredient) => (
                <IngredientCardLink key={ingredient.id} ingredient={ingredient} />
              ))}
            </div>
          </section>
        ))}
      </div>

      <p className="em-faint" style={{ fontSize: 11, textAlign: "center", marginTop: 28 }}>
        Eksempeldata
      </p>
    </div>
  );
}
