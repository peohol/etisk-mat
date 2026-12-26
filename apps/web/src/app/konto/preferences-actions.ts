"use server";

import { revalidatePath } from "next/cache";
import { PreferenceUpdate, defaultUserPreferences, type UserPreferences } from "@etisk-mat/domain";
import { SupabaseUserPreferencesRepository } from "@etisk-mat/repository";
import { withDeviceChanges } from "@/lib/preferences/changes";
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
 * Legger innlogget brukers valg oppå det kontoen har. Bare valgene i `changes` endres, etter regelen i
 * `outstandingChange`, så valg fra en annen enhet blir stående. userId settes ALLTID fra økten (aldri
 * fra klienten), og RLS (auth.uid() = user_id) håndhever at man kun kan skrive sine egne.
 */
export async function savePreferences(input: PreferenceUpdate): Promise<SavePreferencesState> {
  const parsed = PreferenceUpdate.safeParse(input);
  if (!parsed.success) return { error: "Ugyldige preferanser." };
  const user = await getAuthenticatedUser();
  const client = await createSupabaseAuthClient();
  if (!user || !client) return { error: "Du er ikke logget inn." };

  let savedAt: string;
  try {
    const repo = SupabaseUserPreferencesRepository.fromSupabaseClient(client);
    const saved = await repo.updateForUser(user.id, (current) =>
      withDeviceChanges(
        current ?? defaultUserPreferences(user.id, NEVER_SAVED),
        parsed.data.device,
        parsed.data.changes,
      ),
    );
    savedAt = saved.updatedAt;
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
