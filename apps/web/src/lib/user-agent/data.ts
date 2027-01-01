import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SupabaseUserPreferencesRepository } from "@etisk-mat/repository";
import { aliasesFor } from "@/data/ingredients";
import { loadPublishedIngredients } from "@/data/published-ingredients";
import { loadPlannedSides } from "@/lib/meal-calendar/server";
import { loadVisibleRecipeViews } from "@/lib/recipe-visibility";
import { createMenuData, type MenuData } from "./menu-data";

/**
 * Det verktøyene trenger for én bruker. Klienten går utenom radsikkerheten i databasen, så `userId` må komme fra det
 * godkjente tokenet. Oppskriftene er de samme som nettstedet viser.
 */
export async function loadMenuData(client: SupabaseClient, userId: string): Promise<MenuData> {
  const [recipes, ingredients, saved] = await Promise.all([
    loadVisibleRecipeViews(),
    loadPublishedIngredients(),
    SupabaseUserPreferencesRepository.fromSupabaseClient(client).getForUser(userId),
  ]);
  return createMenuData({
    recipes,
    ingredients: ingredients.map((ingredient) => ({
      id: ingredient.id,
      name: ingredient.canonicalName,
      category: ingredient.category,
      aliases: aliasesFor(ingredient.id).map(({ alias }) => alias),
    })),
    saved,
    sidesFor: loadPlannedSides,
  });
}
