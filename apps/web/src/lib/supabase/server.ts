import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSessionUser } from "./session-user";

function readAuthConfig(): { url: string; anonKey: string } | null {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && anonKey ? { url, anonKey } : null;
}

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
  const config = readAuthConfig();
  if (!config) return null;

  const cookieStore = await cookies();
  return createServerClient(config.url, config.anonKey, {
    // Supabase krever at passkeys slås på i klienten så lenge funksjonen er merket som eksperimentell.
    auth: { experimental: { passkey: true } },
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
  return readAuthConfig() !== null;
}

/** Er passkeys slått på i Supabase? Uten et sikkert ja skjules de, og koden på e-post er veien inn. */
export async function arePasskeysEnabled(): Promise<boolean> {
  const config = readAuthConfig();
  if (!config) return false;
  try {
    const response = await fetch(`${config.url}/auth/v1/settings`, {
      headers: { apikey: config.anonKey },
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(3000),
    });
    const settings = (await response.json()) as { passkeys_enabled?: unknown };
    return settings.passkeys_enabled === true;
  } catch {
    return false;
  }
}

/** Innlogget bruker (id + e-post), eller null. */
export async function getAuthenticatedUser(): Promise<{ id: string; email: string } | null> {
  const client = await createSupabaseAuthClient();
  const user = client ? await getSessionUser(client) : null;
  return user?.email ? { id: user.id, email: user.email } : null;
}
