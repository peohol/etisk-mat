import { cache } from "react";
import { defaultFoodCategories, indexCategoryPlacements } from "@etisk-mat/domain";
import type { FoodCategory } from "@etisk-mat/domain";
import { SupabaseFoodCategoryRepository } from "@etisk-mat/repository";
import { onCanonicalIngredientId } from "@/data/ingredient-id-bridge";
import { createSupabaseAdminClient } from "./admin";

/**
 * Factory + lesehjelpere for admin-redigerbare matvarekategorier (innholdsfortegnelse + gruppering),
 * backet av Supabase via service-role (omgår RLS – tabellene har RLS på uten policyer). Returnerer
 * `null`/fallback når Supabase ikke er konfigurert (lokal dev/CI) eller kallet feiler, slik at
 * oversikten alltid rendrer. Samme mønster som `ingredient-display-override.ts`.
 */
export function getFoodCategoryRepository(): SupabaseFoodCategoryRepository | null {
  const client = createSupabaseAdminClient();
  return client ? SupabaseFoodCategoryRepository.fromSupabaseClient(client) : null;
}

/**
 * Matvarekategoriene i sorteringsrekkefølge, request-memoisert (`react`-cache) så innholdsfortegnelsen
 * og seksjonene deler ÉN DB-lesing. Faller tilbake til standardsettet (utledet fra enum-en) når
 * Supabase mangler, tabellen ikke finnes ennå, eller den er tom – da rendrer oversikten fortsatt, med
 * de samme 14 kategoriene som migrasjonen seeder.
 */
export const loadFoodCategories = cache(async (): Promise<FoodCategory[]> => {
  const repo = getFoodCategoryRepository();
  if (!repo) return defaultFoodCategories();
  try {
    const categories = await repo.listCategories();
    return categories.length > 0 ? categories : defaultFoodCategories();
  } catch {
    return defaultFoodCategories();
  }
});

/**
 * Eksplisitte ingrediens→kategori-plasseringer som et raskt oppslag (ingrediens-id → kategori-id),
 * request-memoisert. Tom Map når Supabase mangler eller kallet feiler – da følger alle ingredienser
 * standardplasseringen.
 */
export const loadCategoryPlacements = cache(async (): Promise<Map<string, string>> => {
  const repo = getFoodCategoryRepository();
  if (!repo) return new Map();
  try {
    return indexCategoryPlacements(onCanonicalIngredientId(await repo.listPlacements()));
  } catch {
    return new Map();
  }
});
