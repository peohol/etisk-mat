// Ingrediens-katalogen = ingrediensene som faktisk brukes i de PUBLISERTE oppskriftene
// (ADR 0070/0071-oppfølging). Bygges fra pipeline-køens publiserte oppskrifter og slås opp i
// Matvaretabellen-korpuset (+ ev. pipeline-utkast), slik at "Ingredienser"-modulen, "Hva kan jeg
// lage"-kurven og søket ALLTID er i perfekt samsvar med oppskriftene: ingen testingredienser som
// ikke finnes i en publisert oppskrift, og hver ny oppskrift drar automatisk med seg ingrediensene
// sine når den genererte køen committes (`pnpm --filter @etisk-mat/web sync:recipes`).
//
// Lettvekts-avhengigheter med vilje (kun korpus-data + den bunlede køen, ingen skåring), slik at
// søkesiden og favoritt-laget kan dele katalogen uten å dra inn skåringskoden.

import type { Ingredient, IngredientCategory } from "@etisk-mat/domain";
import { IngredientCategory as IngredientCategoryEnum } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { loadPublishedPipelineData } from "@/data/published-recipes";

/** Matvaretabellen-korpuset (id → ingrediens) – kildebelagte ingredienser med næringsdata. */
const corpusIngredientById = new Map<string, Ingredient>(
  matvaretabellenImport.ingredients.map((ingredient) => [ingredient.id, ingredient]),
);

/** Visningsrekkefølge for kategorier = domene-enumets rekkefølge (delt av alle ingrediensvisninger). */
export const INGREDIENT_CATEGORY_ORDER: readonly IngredientCategory[] = IngredientCategoryEnum.options;

function categoryRank(category: IngredientCategory): number {
  const index = INGREDIENT_CATEGORY_ORDER.indexOf(category);
  return index === -1 ? INGREDIENT_CATEGORY_ORDER.length : index;
}

/**
 * Distinkte ingredienser i de publiserte oppskriftene, sortert på kategori (domene-rekkefølge) og
 * deretter navn. En ingrediens-id slås opp i Matvaretabellen-korpuset, ellers i de publiserte
 * utkast-ingrediensene fra pipelinen (ingredienser uten Matvaretabellen-motpart, f.eks. «vann»).
 * Ider som ikke kan slås opp utelates her, men fanges av `published-ingredients.test.ts` slik at en
 * publisert oppskrift aldri kan referere en ingrediens katalogen ikke kjenner.
 */
function buildPublishedIngredients(): Ingredient[] {
  const data = loadPublishedPipelineData();
  const draftById = new Map(data.ingredientDrafts.map((draft) => [draft.id, draft]));
  const byId = new Map<string, Ingredient>();
  for (const recipe of data.recipes) {
    for (const line of recipe.ingredients) {
      if (byId.has(line.ingredientId)) continue;
      const resolved = corpusIngredientById.get(line.ingredientId) ?? draftById.get(line.ingredientId);
      if (resolved) byId.set(line.ingredientId, resolved);
    }
  }
  return [...byId.values()].sort((a, b) => {
    const byCategory = categoryRank(a.category) - categoryRank(b.category);
    return byCategory !== 0 ? byCategory : a.canonicalName.localeCompare(b.canonicalName, "nb");
  });
}

/** Ingrediens-katalogen for web-appen: kun ingredienser brukt i publiserte oppskrifter. */
export const publishedIngredients: Ingredient[] = buildPublishedIngredients();

/** Slår opp en katalog-ingrediens på slug (for ingrediens-detaljsiden). */
export function publishedIngredientBySlug(slug: string): Ingredient | undefined {
  return publishedIngredients.find((ingredient) => ingredient.slug === slug);
}

/** En kanonisk ingrediens som admin kan velge i `choose_match` (id + lesbart navn). */
export interface CanonicalIngredientOption {
  id: string;
  name: string;
}

/**
 * Hele det kanoniske ingrediens-korpuset (Matvaretabellen + publiserte pipeline-utkast) som id/navn-par,
 * sortert på navn. Brukes som autocomplete-forslag (`<datalist>`) når admin retter en USIKKER match i
 * review-flaten (ADR 0117/0118) – ikke-begrensende: admin kan fortsatt taste en hvilken som helst id.
 */
function buildCanonicalIngredientOptions(): CanonicalIngredientOption[] {
  const byId = new Map<string, string>();
  for (const ingredient of matvaretabellenImport.ingredients) {
    byId.set(ingredient.id, ingredient.canonicalName);
  }
  for (const draft of loadPublishedPipelineData().ingredientDrafts) {
    if (!byId.has(draft.id)) byId.set(draft.id, draft.canonicalName);
  }
  return [...byId.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "nb"));
}

/** Det kanoniske ingrediens-korpuset (id/navn) for `choose_match`-autocomplete. */
export const canonicalIngredientOptions: CanonicalIngredientOption[] = buildCanonicalIngredientOptions();
