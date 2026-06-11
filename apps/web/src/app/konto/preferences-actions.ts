"use server";

import { revalidatePath } from "next/cache";
import {
  UserPreferences,
  defaultUserPreferences,
  type IngredientPreferences,
  type RecipeFilterPreferences,
} from "@etisk-mat/domain";
import { SupabaseUserPreferencesRepository } from "@etisk-mat/repository";
import { createSupabaseAuthClient, getAuthenticatedUser } from "@/lib/supabase/server";

export interface SavePreferencesInput {
  recipeFilters: RecipeFilterPreferences;
  ingredients: IngredientPreferences;
  pantryIngredientIds: string[];
}

export interface SavePreferencesState {
  ok?: boolean;
  error?: string;
}

/** Henter innlogget brukers preferanser (eller standard hvis ingen er lagret). */
export async function loadPreferences(): Promise<UserPreferences | null> {
  const user = await getAuthenticatedUser();
  const client = await createSupabaseAuthClient();
  if (!user || !client) return null;
  const repo = SupabaseUserPreferencesRepository.fromSupabaseClient(client);
  const existing = await repo.getForUser(user.id);
  return existing ?? defaultUserPreferences(user.id, new Date().toISOString());
}

/**
 * Lagrer innlogget brukers preferanser. userId settes ALLTID fra økten (aldri fra klienten), og
 * RLS (auth.uid() = user_id) håndhever at man kun kan skrive sine egne.
 */
export async function savePreferences(input: SavePreferencesInput): Promise<SavePreferencesState> {
  const user = await getAuthenticatedUser();
  const client = await createSupabaseAuthClient();
  if (!user || !client) return { error: "Du er ikke logget inn." };

  const parsed = UserPreferences.safeParse({
    userId: user.id,
    recipeFilters: input.recipeFilters,
    ingredients: input.ingredients,
    pantryIngredientIds: input.pantryIngredientIds,
    updatedAt: new Date().toISOString(),
  });
  if (!parsed.success) return { error: "Ugyldige preferanser." };

  try {
    const repo = SupabaseUserPreferencesRepository.fromSupabaseClient(client);
    await repo.saveForUser(parsed.data);
  } catch {
    return { error: "Klarte ikke å lagre preferansene. Prøv igjen." };
  }
  revalidatePath("/konto");
  revalidatePath("/hva-kan-jeg-lage");
  return { ok: true };
}

/** Sletter innlogget brukers lagrede preferanser («glem meg»-valget). */
export async function deletePreferences(): Promise<SavePreferencesState> {
  const user = await getAuthenticatedUser();
  const client = await createSupabaseAuthClient();
  if (!user || !client) return { error: "Du er ikke logget inn." };
  try {
    const repo = SupabaseUserPreferencesRepository.fromSupabaseClient(client);
    await repo.deleteForUser(user.id);
  } catch {
    return { error: "Klarte ikke å slette preferansene. Prøv igjen." };
  }
  revalidatePath("/hva-kan-jeg-lage");
  return { ok: true };
}
