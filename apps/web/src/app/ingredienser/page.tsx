import type { Metadata } from "next";
import { INGREDIENT_CATEGORY_LABELS_NB } from "@etisk-mat/domain";
import type { Ingredient, IngredientCategory } from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import { aliasesFor } from "@/data/ingredients";
import { INGREDIENT_CATEGORY_ORDER, loadPublishedIngredients } from "@/data/published-ingredients";
import { getLiveIngredients } from "@/data/live-ingredients";
import { IngredientsBrowser } from "@/components/IngredientsBrowser";
import type { BrowsableIngredient, IngredientGroup } from "@/components/IngredientsBrowser";

export const metadata: Metadata = {
  title: "Ingredienser – Etisk mat",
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

function toBrowsable(ingredient: Ingredient): BrowsableIngredient {
  const aliases = aliasesFor(ingredient.id).map((alias) => alias.alias);
  const categoryLabel = INGREDIENT_CATEGORY_LABELS_NB[ingredient.category];
  const coverage = coverageOf(ingredient);
  return {
    slug: ingredient.slug,
    name: ingredient.canonicalName,
    sub: aliases.length > 0 ? aliases.join(", ") : categoryLabel,
    dotColor: COVER_DOT[coverage],
    dotTitle: `Datadekning: ${coverage}`,
    searchText: [ingredient.canonicalName, ...aliases, categoryLabel].join(" ").toLowerCase(),
  };
}

function groupByCategory(list: Ingredient[]): IngredientGroup[] {
  const byCategory = new Map<IngredientCategory, BrowsableIngredient[]>();
  for (const ingredient of list) {
    const items = byCategory.get(ingredient.category) ?? [];
    items.push(toBrowsable(ingredient));
    byCategory.set(ingredient.category, items);
  }
  // Fast kategorirekkefølge (domene-rekkefølge), ikke tilfeldig innsettingsrekkefølge. Navn-sortert
  // innad i hver kategori, så sammenslåtte katalog- og DB-ingredienser står i samsvarende rekkefølge.
  return INGREDIENT_CATEGORY_ORDER.filter((category) => byCategory.has(category)).map(
    (category) => ({
      label: INGREDIENT_CATEGORY_LABELS_NB[category],
      items: (byCategory.get(category) ?? []).sort((a, b) => a.name.localeCompare(b.name, "nb")),
    }),
  );
}

export default async function IngredientsPage() {
  // DB∪seed-katalog per forespørsel (ADR 0131): datalån-utlånere får alltid en oppføring/side, og
  // lånt tetthet er satt. Rask sti til den statiske seed-katalogen når ingen DB-lån finnes.
  const published = await loadPublishedIngredients();

  // Kildebelagte ingredienser fra databasen tas med i SAMME kategori-visning (ikke en egen
  // «Fra databasen»-seksjon, som bare duplikerte oppføringene). Katalog-ingrediensene vinner ved
  // slug-kollisjon (samme regel som `/sok` og detaljsiden), så en DB-ingrediens som IKKE er i det
  // publiserte korpuset (verken oppskriftsbrukt eller datalån-utlåner) fortsatt vises – under sin
  // egen kategori – i stedet for å forsvinne fra ingredienssiden.
  const live = await getLiveIngredients();
  const publishedSlugs = new Set(published.map((ingredient) => ingredient.slug));
  const liveOnly =
    live.status === "ok"
      ? live.items
          .map(({ ingredient }) => ingredient)
          .filter((ingredient) => !publishedSlugs.has(ingredient.slug))
      : [];

  const groups = groupByCategory([...published, ...liveOnly]);

  return (
    <div className="emd-page">
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">
            <Icon name="ingredient" size={26} />
            Ingredienser
          </h1>
          <p className="em-muted" style={{ fontSize: 14, marginTop: 6 }}>
            Ingrediensene som brukes i oppskriftene våre, med næringsinnhold for hver enkelt.
          </p>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <IngredientsBrowser groups={groups} />
      </div>
    </div>
  );
}
