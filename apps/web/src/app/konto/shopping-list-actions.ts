"use server";

import { revalidatePath } from "next/cache";
import { defaultShoppingList, type ShoppingList } from "@etisk-mat/domain";
import { SupabaseShoppingListRepository } from "@etisk-mat/repository";
import { loadVisibleRecipeViews } from "@/lib/recipe-visibility";
import { createSupabaseAuthClient, getAuthenticatedUser } from "@/lib/supabase/server";

export interface ShoppingListActionState {
  ok?: boolean;
  error?: string;
}

const NOT_LOGGED_IN: ShoppingListActionState = {
  error: "Du må være logget inn for å bruke handlelista.",
};

/** Auth-bruker + repository, eller en feiltilstand når innlogging mangler/ikke er konfigurert. */
async function resolveRepo(): Promise<
  { userId: string; repo: SupabaseShoppingListRepository } | { error: ShoppingListActionState }
> {
  const user = await getAuthenticatedUser();
  const client = await createSupabaseAuthClient();
  if (!user || !client) return { error: NOT_LOGGED_IN };
  return { userId: user.id, repo: SupabaseShoppingListRepository.fromSupabaseClient(client) };
}

function revalidate(): void {
  revalidatePath("/handleliste");
  revalidatePath("/hva-kan-jeg-lage");
}

/**
 * Legger en rett til i handlelista for innlogget bruker. Retten slås opp i appens egne, synlige
 * oppskrifter (kan ikke planlegge vilkårlige id-er), og `missingIngredientIds` saneres til faktiske
 * ingredienser i den retten. Idempotent: en allerede planlagt rett er suksess.
 */
export async function addPlannedRecipe(
  recipeId: string,
  missingIngredientIds: string[],
): Promise<ShoppingListActionState> {
  if (typeof recipeId !== "string" || recipeId.length === 0) return { error: "Ugyldig rett." };
  const resolved = await resolveRepo();
  if ("error" in resolved) return resolved.error;
  const { userId, repo } = resolved;

  const view = (await loadVisibleRecipeViews()).find((recipe) => recipe.id === recipeId);
  if (!view) return { error: "Fant ikke retten du prøvde å legge til." };

  // Saner: behold bare id-er som faktisk er ingredienser i retten (ingen vilkårlig injeksjon).
  const validIds = new Set(view.ingredients.map((line) => line.ingredientId));
  const missing = Array.isArray(missingIngredientIds)
    ? [...new Set(missingIngredientIds.filter((id) => typeof id === "string" && validIds.has(id)))]
    : [];

  const now = new Date().toISOString();
  try {
    const current = (await repo.getForUser(userId)) ?? defaultShoppingList(userId, now);
    if (current.plannedRecipes.some((planned) => planned.recipeId === recipeId)) {
      return { ok: true }; // allerede planlagt
    }
    const next: ShoppingList = {
      userId,
      plannedRecipes: [
        ...current.plannedRecipes,
        { recipeId, missingIngredientIds: missing, addedAt: now },
      ],
      checkedIngredientIds: current.checkedIngredientIds,
      updatedAt: now,
    };
    await repo.saveForUser(next);
  } catch (error) {
    console.error("Feil ved planlegging av rett:", error);
    return { error: "Klarte ikke å oppdatere handlelista. Prøv igjen." };
  }
  revalidate();
  return { ok: true };
}

/**
 * Fjerner en planlagt rett. Den utledede lista bygges på nytt fra de gjenværende rettene, så bare
 * den fjernede rettens bidrag forsvinner – overlappende mengder fra andre retter blir igjen.
 * Avkryssinger for ingredienser som ikke lenger er på lista ryddes bort.
 */
export async function removePlannedRecipe(recipeId: string): Promise<ShoppingListActionState> {
  if (typeof recipeId !== "string" || recipeId.length === 0) return { error: "Ugyldig rett." };
  const resolved = await resolveRepo();
  if ("error" in resolved) return resolved.error;
  const { userId, repo } = resolved;

  const now = new Date().toISOString();
  try {
    const current = await repo.getForUser(userId);
    if (!current) return { ok: true };
    const plannedRecipes = current.plannedRecipes.filter(
      (planned) => planned.recipeId !== recipeId,
    );
    const remainingMissing = new Set(
      plannedRecipes.flatMap((planned) => planned.missingIngredientIds),
    );
    const next: ShoppingList = {
      userId,
      plannedRecipes,
      checkedIngredientIds: current.checkedIngredientIds.filter((id) => remainingMissing.has(id)),
      updatedAt: now,
    };
    await repo.saveForUser(next);
  } catch (error) {
    console.error("Feil ved fjerning av planlagt rett:", error);
    return { error: "Klarte ikke å oppdatere handlelista. Prøv igjen." };
  }
  revalidate();
  return { ok: true };
}

/**
 * Krysser en ingrediens av/på som handlet. Bevisst UTEN revalidatePath: klienten oppdaterer
 * avkryssingen optimistisk, og persisteringen er en bakgrunnslagring – vi vil ikke re-rendre hele
 * lista (og miste rulleposisjon) for hvert klikk i butikken.
 */
export async function setShoppingItemChecked(
  ingredientId: string,
  checked: boolean,
): Promise<ShoppingListActionState> {
  if (typeof ingredientId !== "string" || ingredientId.length === 0) {
    return { error: "Ugyldig ingrediens." };
  }
  const resolved = await resolveRepo();
  if ("error" in resolved) return resolved.error;
  const { userId, repo } = resolved;

  const now = new Date().toISOString();
  try {
    const current = (await repo.getForUser(userId)) ?? defaultShoppingList(userId, now);
    // Bare ingredienser som faktisk er på lista (planlagt) kan krysses av – ingen vilkårlige id-er.
    // Rydder samtidig bort ev. foreldede avkryssinger, så raden ikke vokser ubegrenset.
    const onList = new Set(
      current.plannedRecipes.flatMap((planned) => planned.missingIngredientIds),
    );
    if (checked && !onList.has(ingredientId)) return { ok: true };
    const set = new Set(current.checkedIngredientIds.filter((id) => onList.has(id)));
    if (checked) set.add(ingredientId);
    else set.delete(ingredientId);
    const next: ShoppingList = {
      userId,
      plannedRecipes: current.plannedRecipes,
      checkedIngredientIds: [...set],
      updatedAt: now,
    };
    await repo.saveForUser(next);
  } catch (error) {
    console.error("Feil ved avkryssing på handlelista:", error);
    return { error: "Klarte ikke å lagre avkryssingen. Prøv igjen." };
  }
  return { ok: true };
}
