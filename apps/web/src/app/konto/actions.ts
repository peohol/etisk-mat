"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseAuthClient, getAuthenticatedUser } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { safeNextPath } from "@/lib/auth/safe-next";
import { resolveSiteUrl } from "@/lib/site-url";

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
  if (m.includes("password should be at least")) return "Passordet er for kort (minst 6 tegn).";
  if (m.includes("rate limit")) return "For mange forsøk – vent litt og prøv igjen.";
  return "Noe gikk galt. Prøv igjen.";
}

export async function signUp(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const client = await createSupabaseAuthClient();
  if (!client) return NOT_CONFIGURED;
  const credentials = readCredentials(formData);
  if (!credentials) return { error: "Oppgi både e-post og passord." };
  // Bekreft passord: skrivefeil i et skjult felt skal ikke gi en konto man ikke kommer inn på.
  const passwordConfirm = String(formData.get("passwordConfirm") ?? "");
  if (credentials.password !== passwordConfirm) return { error: "Passordene er ikke like." };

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
  // Tilbake til siden brukeren opprinnelig forsøkte å nå (satt av LoginGate), ellers kontosiden.
  redirect(safeNextPath(formData.get("neste")?.toString()));
}

export async function signIn(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const client = await createSupabaseAuthClient();
  if (!client) return NOT_CONFIGURED;
  const credentials = readCredentials(formData);
  if (!credentials) return { error: "Oppgi både e-post og passord." };

  const { error } = await client.auth.signInWithPassword(credentials);
  if (error) return { error: friendlyAuthError(error.message) };
  revalidatePath("/", "layout");
  // Tilbake til siden brukeren opprinnelig forsøkte å nå (satt av LoginGate), ellers kontosiden.
  redirect(safeNextPath(formData.get("neste")?.toString()));
}

/**
 * «Glemt passord»: sender en e-post med lenke som til slutt lander på /auth/reset (der brukeren
 * setter nytt passord). Svarer ALLTID nøytralt («hvis adressen er registrert …») – uavhengig av om
 * e-posten finnes – så skjemaet ikke kan brukes til å sjekke hvem som har konto.
 *
 * `redirectTo` bygges fra den KANONISKE side-URL-en (resolveSiteUrl → SITE_URL/VERCEL_*), ALDRI fra
 * request-headere (Origin/Host/X-Forwarded-*). Header-avledning ville latt en angriper forgifte
 * reset-lenken (peke den mot eget domene) ved å sende offerets e-post med forfalsket Host. Kanonisk
 * URL fjerner den avhengigheten helt; Supabase sin redirect-allowlist er uansett andre forsvarslinje.
 *
 * Lenkeflyt: «Reset password»-e-postmalen bør peke på token_hash-flyten
 * (`{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/auth/reset`) –
 * den virker også når e-posten åpnes i en annen nettleser/enhet. `redirectTo` under er fallback
 * for standardmalen ({{ .ConfirmationURL }}): da går lenken via /auth/callback (PKCE-kodeflyt),
 * som KUN virker i nettleseren som ba om lenken, og redirect-URL-en må stå i Supabase sin
 * allowlist (Authentication → URL Configuration).
 */
export async function requestPasswordReset(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const client = await createSupabaseAuthClient();
  if (!client) return NOT_CONFIGURED;
  const email = String(formData.get("email") ?? "").trim();
  if (!email) return { error: "Oppgi e-postadressen din." };

  const { error } = await client.auth.resetPasswordForEmail(email, {
    redirectTo: `${resolveSiteUrl()}/auth/callback?next=/auth/reset`,
  });
  // Rate limit er verdt å vise; alt annet får det nøytrale svaret (ingen e-post-enumerering).
  if (error && error.message.toLowerCase().includes("rate limit")) {
    return { error: "For mange forsøk – vent litt og prøv igjen." };
  }
  return {
    message:
      "Hvis adressen er registrert hos oss, har vi sendt en e-post med lenke for å sette nytt passord.",
  };
}

/**
 * Endrer passordet for den innloggede brukeren. Krever nåværende passord (verifiseres ved å
 * re-autentisere – `signInWithPassword` feiler ved feil passord), og at de to nye feltene er like.
 * userId/økt kommer fra cookien; ingenting tas fra klienten utover passordene selv.
 */
export async function changePassword(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const client = await createSupabaseAuthClient();
  if (!client) return NOT_CONFIGURED;
  const user = await getAuthenticatedUser();
  if (!user) return { error: "Du er ikke logget inn." };

  const currentPassword = String(formData.get("currentPassword") ?? "");
  const password = String(formData.get("password") ?? "");
  const passwordConfirm = String(formData.get("passwordConfirm") ?? "");
  if (!currentPassword || !password) return { error: "Fyll ut både nåværende og nytt passord." };
  if (password !== passwordConfirm) return { error: "Passordene er ikke like." };
  if (password === currentPassword) return { error: "Det nye passordet må være ulikt det gamle." };

  // Verifiser nåværende passord (re-autentisering). Feil passord → tydelig, avgrenset feilmelding.
  const { error: signInError } = await client.auth.signInWithPassword({
    email: user.email,
    password: currentPassword,
  });
  if (signInError) return { error: "Feil nåværende passord." };

  const { error } = await client.auth.updateUser({ password });
  if (error) return { error: friendlyAuthError(error.message) };

  revalidatePath("/konto");
  return { message: "Passordet er endret." };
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

/**
 * Sletter brukerens konto OG alle data knyttet til den (vurderinger, favoritter, preferanser).
 * Krever service_role (auth.admin). Logger ut og sender til /konto etterpå.
 *
 * Handlingen er UGJENKALLELIG, så vi krever re-autentisering med nåværende passord (samme mønster
 * som changePassword). Da holder det ikke med en kapret økt/CSRF alene for å slette kontoen; man må
 * kjenne passordet. Passordet tas kun til verifisering og lagres/logges aldri.
 */
export async function deleteAccount(currentPassword: string): Promise<AuthFormState> {
  const user = await getAuthenticatedUser();
  if (!user) return { error: "Du er ikke logget inn." };

  const password = typeof currentPassword === "string" ? currentPassword : "";
  if (!password) return { error: "Skriv inn passordet ditt for å bekrefte slettingen." };

  // Re-autentiser: feil passord → avbryt før noe slettes.
  const authClientForCheck = await createSupabaseAuthClient();
  if (!authClientForCheck) return NOT_CONFIGURED;
  const { error: reauthError } = await authClientForCheck.auth.signInWithPassword({
    email: user.email,
    password,
  });
  if (reauthError) return { error: "Feil passord." };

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
