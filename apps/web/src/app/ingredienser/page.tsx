import type { Metadata } from "next";
import { INGREDIENT_CATEGORY_LABELS_NB } from "@etisk-mat/domain";
import type { Ingredient, IngredientCategory } from "@etisk-mat/domain";
import { CaveatBox } from "@etisk-mat/ui";
import { aliasesFor, ingredients } from "@/data/ingredients";
import { INGREDIENT_CATEGORY_ORDER } from "@/data/published-ingredients";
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
  // Fast kategorirekkefølge (domene-rekkefølge), ikke tilfeldig innsettingsrekkefølge.
  return INGREDIENT_CATEGORY_ORDER.filter((category) => byCategory.has(category)).map((category) => ({
    label: INGREDIENT_CATEGORY_LABELS_NB[category],
    items: byCategory.get(category) ?? [],
  }));
}

export default async function IngredientsPage() {
  const groups = groupByCategory(ingredients);

  // Kildebelagte ingredienser fra databasen (hvis konfigurert) – søkbare sammen med resten.
  const live = await getLiveIngredients();
  let liveCaveat: { warn?: boolean; text: string } | null = null;
  if (live.status === "not_configured") {
    liveCaveat = {
      text: "Live-databasen er ikke konfigurert i dette miljøet. Når databasen er koblet til, vises de lagrede, kildebelagte ingrediensene her også.",
    };
  } else if (live.status === "error") {
    liveCaveat = { warn: true, text: "Kunne ikke hente ingredienser fra databasen akkurat nå. Prøv igjen senere." };
  } else if (live.items.length === 0) {
    liveCaveat = { text: "Databasen er tilkoblet, men inneholder ingen ingredienser ennå." };
  } else {
    groups.unshift({
      label: "Fra databasen · kildebelagt",
      items: live.items.map(({ ingredient }) => toBrowsable(ingredient)),
    });
  }

  return (
    <div className="emd-page">
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">Ingredienser</h1>
          <p className="em-muted" style={{ fontSize: 14, marginTop: 6 }}>
            Standardiserte navn, næringsdata og datadekning per ingrediens. Listen speiler
            ingrediensene i de publiserte oppskriftene, med næringsdata fra Matvaretabellen.
          </p>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        {liveCaveat ? <CaveatBox warn={liveCaveat.warn}>{liveCaveat.text}</CaveatBox> : null}
        <IngredientsBrowser groups={groups} />
      </div>

      <p className="em-faint" style={{ fontSize: 11, textAlign: "center", marginTop: 28 }}>
        Ingrediensene er hentet fra de publiserte oppskriftene. Næringsdata fra Matvaretabellen.
      </p>
    </div>
  );
}
