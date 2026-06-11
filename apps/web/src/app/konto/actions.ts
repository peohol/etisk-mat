"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseAuthClient } from "@/lib/supabase/server";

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
