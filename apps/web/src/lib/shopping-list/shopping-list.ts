// Server-side handleliste-laget (ADR 0086). Leser brukerens lagrede handleliste (planlagte retter +
// avkryssinger) med AUTH-klienten (RLS: egen rad) og UTLEDER den faktiske lista – summerte mengder,
// prisanslag og kategori-gruppering – fra rettenes oppskriftsdata. Selve mengdene/prisene lagres
// aldri; de bygges på nytt hver gang, slik at fjerning av én rett automatisk trekker fra dens bidrag.
//
// Importeres KUN server-side (auth-klient + skåringsavhengig oppskriftsdata).

import {
  INGREDIENT_CATEGORY_LABELS_NB,
  IngredientCategory,
  defaultShoppingList,
  type ShoppingList,
} from "@etisk-mat/domain";
import { SupabaseShoppingListRepository } from "@etisk-mat/repository";
import { ingredientPriceView } from "@/data/ingredient-price";
import type { PriceExpansion } from "@etisk-mat/public-data";
import { loadActivePriceExpansion } from "@/lib/supabase/ingredient-price-snapshot";
import type { RecipeView } from "@/lib/recipe-data";
import { loadVisibleRecipeViews } from "@/lib/recipe-visibility";
import { createSupabaseAuthClient, getAuthenticatedUser } from "@/lib/supabase/server";
import {
  aggregateShoppingList,
  type ShoppingContribution,
  type ShoppingIngredientMeta,
  type ShoppingListView,
} from "./aggregate";

/**
 * Navn/kategori/kilopris per ingrediens-id, fra linjene i de planlagte rettene (samme navn og kategori som
 * på oppskriftssiden, og aldri en ingrediens uten navn) + Kassalapp-prisene. Prisene leses per forespørsel
 * (versjonerte DB-rader foran det committede snapshotet, ADR 0177).
 */
export function ingredientMeta(
  views: readonly Pick<RecipeView, "ingredients">[],
  prices: PriceExpansion,
): ReadonlyMap<string, ShoppingIngredientMeta> {
  return new Map(
    views
      .flatMap((view) => view.ingredients)
      .map((line) => {
        const price = ingredientPriceView(line.ingredientId, [], prices);
        return [
          line.ingredientId,
          {
            name: line.name,
            category: line.category,
            nokPerKg: price?.nokPerKg,
            nokPerKgLow: price?.nokPerKgLow,
            nokPerKgHigh: price?.nokPerKgHigh,
          } satisfies ShoppingIngredientMeta,
        ];
      }),
  );
}

/** Én planlagt rett som vist på konto-siden (med lenke når oppskriften fortsatt finnes). */
export interface PlannedRecipeView {
  recipeId: string;
  title: string;
  href: string | null;
  /** Antall ingredienser denne retten bidro med til lista (det den manglet ved planlegging). */
  missingCount: number;
}

export interface MyShoppingListData {
  plannedRecipes: PlannedRecipeView[];
  list: ShoppingListView;
}

/** Summert masse (gram) per ingrediens-id for en oppskrift (fra de masse-løste bidragene). */
function recipeGramsByIngredient(view: RecipeView): Map<string, number> {
  const grams = new Map<string, number>();
  for (const contribution of view.ingredientContributions) {
    if (contribution.grams === undefined) continue;
    grams.set(
      contribution.ingredientId,
      (grams.get(contribution.ingredientId) ?? 0) + contribution.grams,
    );
  }
  return grams;
}

/**
 * Henter brukerens lagrede handleliste. Returnerer en tom liste når ingen er lagret, og `null` når
 * brukeren ikke er innlogget / Supabase ikke er konfigurert / et oppslag feiler (degraderer pent).
 */
export async function getMyShoppingList(): Promise<ShoppingList | null> {
  const user = await getAuthenticatedUser();
  const client = await createSupabaseAuthClient();
  if (!user || !client) return null;
  try {
    const repo = SupabaseShoppingListRepository.fromSupabaseClient(client);
    return (
      (await repo.getForUser(user.id)) ?? defaultShoppingList(user.id, new Date().toISOString())
    );
  } catch (error) {
    console.error("Feil ved henting av handleliste:", error);
    return null;
  }
}

/** Recipe-id-ene som ligger i brukerens handleliste (for «Lagt til»-tilstand på oppskriftskortene). */
export async function loadPlannedRecipeIds(): Promise<Set<string>> {
  const stored = await getMyShoppingList();
  if (!stored) return new Set();
  return new Set(stored.plannedRecipes.map((planned) => planned.recipeId));
}

/**
 * Bygger den fulle handleliste-visningen for konto-siden: planlagte retter (med lenker) + den
 * utledede, kategorisorterte ingredienslista med prisanslag. `null` når brukeren ikke er innlogget.
 */
export async function loadMyShoppingList(): Promise<MyShoppingListData | null> {
  const stored = await getMyShoppingList();
  if (stored === null) return null;

  const [views, prices] = await Promise.all([loadVisibleRecipeViews(), loadActivePriceExpansion()]);
  const viewById = new Map(views.map((view) => [view.id, view]));

  const contributions: ShoppingContribution[] = [];
  const plannedRecipes: PlannedRecipeView[] = [];
  const plannedViews: RecipeView[] = [];
  for (const planned of stored.plannedRecipes) {
    const view = viewById.get(planned.recipeId);
    plannedRecipes.push({
      recipeId: planned.recipeId,
      title: view?.title ?? "(ukjent rett)",
      href: view ? `/oppskrifter/${view.slug}` : null,
      missingCount: planned.missingIngredientIds.length,
    });
    if (!view) continue;
    plannedViews.push(view);
    const gramsById = recipeGramsByIngredient(view);
    for (const ingredientId of planned.missingIngredientIds) {
      contributions.push({ ingredientId, grams: gramsById.get(ingredientId) });
    }
  }

  // Nyeste planlagte rett øverst (lista lagres i planleggingsrekkefølge).
  plannedRecipes.reverse();

  const list = aggregateShoppingList({
    contributions,
    metaById: ingredientMeta(plannedViews, prices),
    checkedIngredientIds: new Set(stored.checkedIngredientIds),
    categoryOrder: IngredientCategory.options,
    categoryLabels: INGREDIENT_CATEGORY_LABELS_NB,
  });

  return { plannedRecipes, list };
}
