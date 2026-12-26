"use server";

import { revalidatePath } from "next/cache";
import { UserPreferences, defaultUserPreferences } from "@etisk-mat/domain";
import { SupabaseUserPreferencesRepository } from "@etisk-mat/repository";
import type { PersistedPreferences } from "@/lib/preferences/types";
import { createSupabaseAuthClient, getAuthenticatedUser } from "@/lib/supabase/server";

export interface SavePreferencesState {
  ok?: boolean;
  /** Når valgene ble lagret (tjenerens klokke), så klienten vet hvilke sider som er laget etterpå. */
  savedAt?: string;
  error?: string;
}

/** Tidspunktet som betyr «aldri lagret» – fast, så klienten ser forskjell på det og en lagring. */
const NEVER_SAVED = new Date(0).toISOString();

/** Henter innlogget brukers preferanser (eller standard hvis ingen er lagret). */
export async function loadPreferences(): Promise<UserPreferences | null> {
  const user = await getAuthenticatedUser();
  const client = await createSupabaseAuthClient();
  if (!user || !client) return null;
  const repo = SupabaseUserPreferencesRepository.fromSupabaseClient(client);
  const existing = await repo.getForUser(user.id);
  return existing ?? defaultUserPreferences(user.id, NEVER_SAVED);
}

/**
 * Lagrer de valgene innlogget bruker har endret, oppå det som allerede er lagret. Bare feltene i
 * `patch` endres, så en eldre fane ikke skriver over valg som er gjort et annet sted. userId settes
 * ALLTID fra økten (aldri fra klienten), og RLS (auth.uid() = user_id) håndhever at man kun kan
 * skrive sine egne.
 */
export async function savePreferences(
  patch: Partial<PersistedPreferences>,
): Promise<SavePreferencesState> {
  const user = await getAuthenticatedUser();
  const client = await createSupabaseAuthClient();
  if (!user || !client) return { error: "Du er ikke logget inn." };

  const savedAt = new Date().toISOString();
  try {
    const repo = SupabaseUserPreferencesRepository.fromSupabaseClient(client);
    const existing =
      (await repo.getForUser(user.id)) ?? defaultUserPreferences(user.id, NEVER_SAVED);
    const parsed = UserPreferences.safeParse({
      userId: user.id,
      recipeFilters: patch.recipeFilters ?? existing.recipeFilters,
      ingredients: patch.ingredients ?? existing.ingredients,
      pantryIngredientIds: patch.pantryIngredientIds ?? existing.pantryIngredientIds,
      updatedAt: savedAt,
    });
    if (!parsed.success) return { error: "Ugyldige preferanser." };
    await repo.saveForUser(parsed.data);
  } catch {
    return { error: "Klarte ikke å lagre preferansene. Prøv igjen." };
  }
  revalidatePath("/konto");
  revalidatePath("/hva-kan-jeg-lage");
  return { ok: true, savedAt };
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
