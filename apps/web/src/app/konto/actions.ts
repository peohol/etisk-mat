"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseAuthClient, getAuthenticatedUser } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface AuthFormState {
  error?: string;
  message?: string;
}

const NOT_CONFIGURED: AuthFormState = {
  error: "Innlogging er ikke konfigurert i dette miljøet ennå.",
};

function readCredentials(formData: FormData): { email: string; password: string } | null {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return null;
  return { email, password };
}

/** Oversetter kjente Supabase-feil til norsk klartekst (uten å lekke tekniske detaljer). */
function friendlyAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "Feil e-post eller passord.";
  if (m.includes("already registered")) return "E-postadressen er allerede registrert.";
  if (m.includes("password should be at least"))
    return "Passordet er for kort (minst 6 tegn).";
  if (m.includes("rate limit")) return "For mange forsøk – vent litt og prøv igjen.";
  return "Noe gikk galt. Prøv igjen.";
}

export async function signUp(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const client = await createSupabaseAuthClient();
  if (!client) return NOT_CONFIGURED;
  const credentials = readCredentials(formData);
  if (!credentials) return { error: "Oppgi både e-post og passord." };

  const { data, error } = await client.auth.signUp(credentials);
  if (error) return { error: friendlyAuthError(error.message) };
  // Med e-postbekreftelse på gir signUp en bruker uten økt; ellers er man innlogget med en gang.
  if (data.session === null) {
    return {
      message:
        "Konto opprettet. Sjekk e-posten din og klikk på bekreftelseslenken før du logger inn.",
    };
  }
  revalidatePath("/", "layout");
  redirect("/konto");
}

export async function signIn(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const client = await createSupabaseAuthClient();
  if (!client) return NOT_CONFIGURED;
  const credentials = readCredentials(formData);
  if (!credentials) return { error: "Oppgi både e-post og passord." };

  const { error } = await client.auth.signInWithPassword(credentials);
  if (error) return { error: friendlyAuthError(error.message) };
  revalidatePath("/", "layout");
  redirect("/konto");
}

export async function signOut(): Promise<void> {
  const client = await createSupabaseAuthClient();
  if (client) await client.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/konto");
}

/** Tabeller eid av brukeren – ryddes ved kontosletting (ingen FK til auth.users, så manuelt). */
const USER_OWNED_TABLES = ["user_ratings", "favorites", "user_preferences"] as const;

/**
 * Sletter brukerens konto OG alle data knyttet til den (vurderinger, favoritter, preferanser).
 * Krever service_role (auth.admin). Logger ut og sender til /konto etterpå.
 */
export async function deleteAccount(): Promise<AuthFormState> {
  const user = await getAuthenticatedUser();
  if (!user) return { error: "Du er ikke logget inn." };
  const admin = createSupabaseAdminClient();
  if (!admin) return NOT_CONFIGURED;

  // Rydd brukerdata først (service_role omgår RLS), så selve auth-brukeren.
  for (const table of USER_OWNED_TABLES) {
    const { error } = await admin.from(table).delete().eq("user_id", user.id);
    if (error) return { error: "Klarte ikke å slette kontodataene dine. Prøv igjen." };
  }
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return { error: "Klarte ikke å slette kontoen. Prøv igjen." };

  const authClient = await createSupabaseAuthClient();
  if (authClient) await authClient.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/konto?slettet=1");
}
