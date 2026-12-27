"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAuthClient, getAuthenticatedUser } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  friendlyAuthError,
  isSendLimit,
  normalizeEmail,
  normalizeLoginCode,
} from "@/lib/auth/login-code";
import { safeNextPath } from "@/lib/auth/safe-next";

export interface AuthResult {
  error?: string;
}

export interface SendCodeResult extends AuthResult {
  /** Satt når brukeren kan gå videre og skrive inn en kode. */
  email?: string;
}

const NOT_CONFIGURED: AuthResult = {
  error: "Innlogging er ikke konfigurert i dette miljøet ennå.",
};
const INVALID_CODE: AuthResult = { error: "Skriv inn alle sifrene i koden fra e-posten." };

/** Ber Supabase sende en engangskode. Koden, varigheten og ventetiden mellom hver kode styres der. */
async function requestCode(client: SupabaseClient, email: string, shouldCreateUser: boolean) {
  const { error } = await client.auth.signInWithOtp({ email, options: { shouldCreateUser } });
  return error;
}

/**
 * Første steg i innloggingen. Finnes ikke kontoen, opprettes den når koden bekreftes. Svaret er det samme
 * enten adressen har konto eller ikke, så skjemaet kan ikke brukes til å finne ut hvem som har det.
 */
export async function sendLoginCode(rawEmail: string): Promise<SendCodeResult> {
  const client = await createSupabaseAuthClient();
  if (!client) return NOT_CONFIGURED;
  const email = normalizeEmail(rawEmail);
  if (!email) return { error: "E-postadressen ser ikke riktig ut." };
  const error = await requestCode(client, email, true);
  if (!error) return { email };
  // Har brukeren nettopp fått en kode, gjelder den fortsatt: gå videre, men si at ingen ny er sendt.
  if (isSendLimit(error)) {
    return { email, error: "Ingen ny kode er sendt ennå. Bruk den forrige, eller vent litt." };
  }
  return { error: friendlyAuthError(error) };
}

async function finishLogin(next: string | undefined): Promise<never> {
  revalidatePath("/", "layout");
  // Tilbake til siden brukeren opprinnelig forsøkte å nå (satt av LoginGate), ellers kontosiden.
  redirect(safeNextPath(next));
}

/** Andre steg: koden byttes i en innlogget økt. En kode virker bare én gang. */
export async function verifyLoginCode(
  rawEmail: string,
  rawCode: string,
  next?: string,
): Promise<AuthResult> {
  const client = await createSupabaseAuthClient();
  if (!client) return NOT_CONFIGURED;
  const email = normalizeEmail(rawEmail);
  const token = normalizeLoginCode(rawCode);
  if (!email || !token) return INVALID_CODE;

  const { error } = await client.auth.verifyOtp({ email, token, type: "email" });
  if (error) return { error: friendlyAuthError(error) };
  return finishLogin(next);
}

/** Midlertidig reserve til kodene er bekreftet i drift (ADR 0047, tillegg 2026-12-26). */
export async function signInWithPassword(
  rawEmail: string,
  password: string,
  next?: string,
): Promise<AuthResult> {
  const client = await createSupabaseAuthClient();
  if (!client) return NOT_CONFIGURED;
  const email = normalizeEmail(rawEmail);
  if (!email || typeof password !== "string" || !password) {
    return { error: "Oppgi både e-post og passord." };
  }
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) return { error: friendlyAuthError(error) };
  return finishLogin(next);
}

export async function signOut(): Promise<void> {
  const client = await createSupabaseAuthClient();
  if (client) await client.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/konto");
}

/** Tabeller eid av brukeren – ryddes ved kontosletting (ingen FK til auth.users, så manuelt). */
const USER_OWNED_TABLES = [
  "user_ratings",
  "favorites",
  "user_preferences",
  "shopping_lists",
] as const;

/** Sender koden som bekrefter sletting. Adressen kommer fra økten, aldri fra klienten. */
export async function sendDeletionCode(): Promise<AuthResult> {
  const user = await getAuthenticatedUser();
  if (!user) return { error: "Du er ikke logget inn." };
  const client = await createSupabaseAuthClient();
  if (!client) return NOT_CONFIGURED;
  const error = await requestCode(client, user.email, false);
  if (!error) return {};
  // Den forrige koden kan være brukt opp av innloggingen, så her må man vente på en ny.
  return {
    error: isSendLimit(error)
      ? "Vi kan ikke sende en ny kode ennå. Vent et minutt og prøv igjen."
      : friendlyAuthError(error),
  };
}

/**
 * Sletter brukerens konto OG alle data knyttet til den (vurderinger, favoritter, preferanser).
 * Krever service_role (auth.admin). Logger ut og sender til /konto etterpå.
 *
 * Handlingen er UGJENKALLELIG, så vi krever en ny engangskode på e-post. Da holder det ikke med en
 * kapret økt alene for å slette kontoen; man må også ha tilgang til e-posten.
 */
export async function deleteAccount(rawCode: string): Promise<AuthResult> {
  const user = await getAuthenticatedUser();
  if (!user) return { error: "Du er ikke logget inn." };

  const token = normalizeLoginCode(rawCode);
  if (!token) return INVALID_CODE;
  const authClientForCheck = await createSupabaseAuthClient();
  if (!authClientForCheck) return NOT_CONFIGURED;
  const { data: verified, error: codeError } = await authClientForCheck.auth.verifyOtp({
    email: user.email,
    token,
    type: "email",
  });
  if (codeError) return { error: friendlyAuthError(codeError) };
  if (verified.user?.id !== user.id) return { error: "Noe gikk galt. Prøv igjen." };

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
