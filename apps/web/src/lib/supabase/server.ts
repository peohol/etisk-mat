import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Server-side Supabase-klient for AUTH (cookie-basert økt) – brukes i Server Components,
 * Server Actions og Route Handlers. All auth skjer på serveren; ingen nøkler eksponeres i
 * nettleseren (derfor trengs ingen NEXT_PUBLIC_*-variabler).
 *
 * Bruker anon-nøkkelen (designet for å være offentlig, og RLS begrenser den uansett) – ALDRI
 * service_role i brukerflyt. Returnerer null når miljøvariablene ikke er satt, slik at appen
 * degraderer pent (innlogging vises som «ikke konfigurert») i miljøer uten Supabase.
 */
export async function createSupabaseAuthClient(): Promise<SupabaseClient | null> {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;

  const cookieStore = await cookies();
  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Kalt fra en Server Component (read-only cookies). Trygt å ignorere når
          // middleware/Server Actions håndterer selve økt-oppdateringen.
        }
      },
    },
  });
}

/** Er Supabase Auth konfigurert i dette miljøet? */
export function isSupabaseAuthConfigured(): boolean {
  return Boolean(
    (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL) &&
      (process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  );
}

// Antall NYE forsøk på getUser() ved en forbigående nettverksfeil (i tillegg til det første).
const GET_USER_RETRIES = 2;

/**
 * Innlogget bruker (id + e-post), eller null.
 *
 * `getUser()` validerer øktstokenet mot Supabase Auth over nettverk. En FORBIGÅENDE nettverksfeil
 * (tjenesten kortvarig utilgjengelig, 5xx, tidsavbrudd) gir en `AuthRetryableFetchError` – og siden
 * `auth-js` ikke prøver dette kallet på nytt internt, ville ett blaff vist en faktisk innlogget
 * bruker innloggingsskjemaet (i en Server Component kan vi ikke skrive cookies, så feilen ble før
 * bare slukt → null). Vi forsøker derfor på nytt et par ganger ved nettopp slike feil.
 *
 * Endelige utfall – «ingen økt» (utlogget) og ugyldig/utløpt token uten gyldig refresh – er IKKE
 * retrybare og gir null med en gang, så utloggede brukere får ingen ekstra ventetid.
 */
export async function getAuthenticatedUser(): Promise<{ id: string; email: string } | null> {
  const client = await createSupabaseAuthClient();
  if (!client) return null;

  for (let attempt = 0; ; attempt++) {
    const { data, error } = await client.auth.getUser();
    if (!error) return data.user?.email ? { id: data.user.id, email: data.user.email } : null;
    // Bare forbigående nettverksfeil er verdt et nytt forsøk; alt annet er en endelig auth-tilstand.
    if (error.name !== "AuthRetryableFetchError" || attempt >= GET_USER_RETRIES) return null;
    await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
  }
}
