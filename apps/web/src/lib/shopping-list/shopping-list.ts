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
import type { RecipeView } from "@/lib/recipe-data";
import { ingredientNameList, upperFirst } from "@/lib/text";
import { loadVisibleRecipeViews } from "@/lib/recipe-visibility";
import { createSupabaseAuthClient, getAuthenticatedUser } from "@/lib/supabase/server";
import {
  aggregateShoppingList,
  type ShoppingContribution,
  type ShoppingIngredientMeta,
  type ShoppingListView,
} from "./aggregate";

/**
 * Navn og kategori per ingrediens-id, fra linjene i de planlagte rettene (aldri en ingrediens uten navn). Navnet har
 * med egenskapene man må vite i butikken: «Kvernet kalvekjøtt». Trenger rettene ulike varianter, nevnes alle.
 */
export function ingredientMeta(
  views: readonly Pick<RecipeView, "ingredients">[],
): ReadonlyMap<string, ShoppingIngredientMeta> {
  const variants = new Map<string, { names: Set<string>; category: IngredientCategory }>();
  for (const line of views.flatMap((view) => view.ingredients)) {
    const known = variants.get(line.ingredientId);
    if (known) known.names.add(line.purchaseName);
    else
      variants.set(line.ingredientId, {
        names: new Set([line.purchaseName]),
        category: line.category,
      });
  }
  return new Map(
    [...variants].map(([id, { names, category }]) => [
      id,
      { name: upperFirst(ingredientNameList([...names])), category },
    ]),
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

/** Rettens linjer til handlelista, med masse og pris for hele oppskriften. */
export const viewContributions = (
  view: Pick<RecipeView, "ingredientContributions" | "ingredients">,
): ShoppingContribution[] =>
  view.ingredientContributions.map((contribution, index) => {
    const line = view.ingredients[index];
    return {
      ingredientId: contribution.ingredientId,
      grams: contribution.grams,
      ...(line?.estimateBasis !== undefined
        ? { estimate: line.estimatedPortion ? ("portion" as const) : ("calculation" as const) }
        : {}),
      priceCentralNok: contribution.priceCentralNok,
      priceLowNok: contribution.priceLowNok,
      priceHighNok: contribution.priceHighNok,
      priceUncorrected: contribution.priceUncorrected,
      priceEstimatedFrom: contribution.priceEstimatedFrom,
    };
  });

/**
 * Bidragene for ingrediensene brukeren mangler. En ingrediens uten masse er med uten mengde og pris.
 */
export function shoppingContributions(
  view: Pick<RecipeView, "ingredientContributions" | "ingredients">,
  missingIngredientIds: readonly string[],
): ShoppingContribution[] {
  const all = viewContributions(view);
  return missingIngredientIds.flatMap((ingredientId): ShoppingContribution[] => {
    const lines = all.filter((line) => line.ingredientId === ingredientId);
    return lines.length > 0 ? lines : [{ ingredientId }];
  });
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
  return stored && buildShoppingList(stored, await loadVisibleRecipeViews());
}

/** Handlelista slik den vises, utledet av det som er lagret og oppskriftene som er synlige. */
export function buildShoppingList(
  stored: Pick<ShoppingList, "plannedRecipes" | "checkedIngredientIds">,
  views: readonly RecipeView[],
): MyShoppingListData {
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
    contributions.push(...shoppingContributions(view, planned.missingIngredientIds));
  }

  // Nyeste planlagte rett øverst (lista lagres i planleggingsrekkefølge).
  plannedRecipes.reverse();

  const list = aggregateShoppingList({
    contributions,
    metaById: ingredientMeta(plannedViews),
    checkedIngredientIds: new Set(stored.checkedIngredientIds),
    categoryOrder: IngredientCategory.options,
    categoryLabels: INGREDIENT_CATEGORY_LABELS_NB,
  });

  return { plannedRecipes, list };
}
