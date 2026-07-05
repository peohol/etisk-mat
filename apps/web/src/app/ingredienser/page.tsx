import type { Metadata } from "next";
import { applyIngredientDisplayOverride, INGREDIENT_CATEGORY_LABELS_NB } from "@etisk-mat/domain";
import type { Ingredient, IngredientCategory } from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import { aliasesFor } from "@/data/ingredients";
import { INGREDIENT_CATEGORY_ORDER, loadPublishedIngredients } from "@/data/published-ingredients";
import { getLiveIngredients } from "@/data/live-ingredients";
import { entityImagePublicUrl, loadAllEntityImages } from "@/lib/supabase/entity-image";
import { IngredientsBrowser } from "@/components/IngredientsBrowser";
import type { BrowsableIngredient, IngredientGroup } from "@/components/IngredientsBrowser";
import type { StoredEntityImage } from "@etisk-mat/domain";
import { isCurrentUserAdmin } from "@/lib/supabase/admin-auth";
import { ingredientUsageByStorage } from "@/lib/ingredient-admin-data";
import { resolveIngredientStorageId } from "@/data/ingredient-registry";
import { loadActiveDisplayOverrides } from "@/lib/supabase/ingredient-display-override";

export const metadata: Metadata = {
  title: "Ingredienser – Etisk mat",
};

// Les fra databasen ved hver forespørsel (ikke ved bygg), slik at innholdet er ferskt.
export const dynamic = "force-dynamic";

function toBrowsable(
  ingredient: Ingredient,
  images: ReadonlyMap<string, StoredEntityImage>,
  unused: boolean,
): BrowsableIngredient {
  const aliases = aliasesFor(ingredient.id).map((alias) => alias.alias);
  const categoryLabel = INGREDIENT_CATEGORY_LABELS_NB[ingredient.category];
  // Bilde (ADR 0150): nøklet på fixture-id, samme som detaljsiden. Kategori vises IKKE i kortet
  // (den står allerede som seksjonsoverskrift) – bare navn, ev. alias og bilde.
  const image = images.get(`ingredient:${ingredient.id}`);
  const imageUrl = image ? entityImagePublicUrl(image.storagePath) : null;
  return {
    slug: ingredient.slug,
    name: ingredient.canonicalName,
    ...(aliases.length > 0 ? { alias: aliases.join(", ") } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    // Kategorien beholdes i søketeksten (skjult) så man fortsatt kan søke på f.eks. «korn».
    searchText: [ingredient.canonicalName, ...aliases, categoryLabel].join(" ").toLowerCase(),
    ...(unused ? { unused: true } : {}),
  };
}

function groupByCategory(
  list: Ingredient[],
  images: ReadonlyMap<string, StoredEntityImage>,
  isUnused: (ingredient: Ingredient) => boolean,
): IngredientGroup[] {
  const byCategory = new Map<IngredientCategory, BrowsableIngredient[]>();
  for (const ingredient of list) {
    const items = byCategory.get(ingredient.category) ?? [];
    items.push(toBrowsable(ingredient, images, isUnused(ingredient)));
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
  // Visningsoverlegg (ADR 0152): katalog-ingrediensene har allerede fått sitt (via loadPublishedIngredients);
  // DB-egne ingredienser får det her, så et rettet navn/kategori også slår ut i oversikten.
  const displayOverrides = await loadActiveDisplayOverrides();
  const liveOnly =
    live.status === "ok"
      ? live.items
          .map(({ ingredient }) =>
            applyIngredientDisplayOverride(ingredient, displayOverrides.get(ingredient.id)),
          )
          .filter((ingredient) => !publishedSlugs.has(ingredient.slug))
      : [];

  // «Ikke i bruk»-merking (ADR 0152): kun for admin. Katalog-id-er broes til lagrings-id før
  // oppslag; live-rader bruker sin egen id. Vanlige besøkende får aldri merkingen i markup-en.
  const isAdmin = await isCurrentUserAdmin();
  const usage = isAdmin ? await ingredientUsageByStorage() : null;
  const isUnused = (ingredient: Ingredient): boolean => {
    if (!usage) return false;
    const storageId = publishedSlugs.has(ingredient.slug)
      ? resolveIngredientStorageId(ingredient.id)
      : ingredient.id;
    return (usage.get(storageId) ?? 0) === 0;
  };

  const images = await loadAllEntityImages();
  const groups = groupByCategory([...published, ...liveOnly], images, isUnused);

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
