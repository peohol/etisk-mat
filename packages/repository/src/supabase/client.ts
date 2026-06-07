import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";

export type { SupabaseClient };

/**
 * Oppretter en SERVER-SIDE Supabase-klient med service-role-nøkkel.
 *
 * ADVARSEL: service-role omgår RLS. Denne klienten skal ALDRI brukes i
 * browser/klient-komponenter. Kun server-side, via repository-laget.
 *
 * Leser miljøvariabler ved kall (ikke ved import), og kobler ikke til før den
 * faktisk brukes. Kaster RepositoryError hvis nødvendige variabler mangler.
 */
export function createSupabaseServerClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new RepositoryError(
      "Mangler SUPABASE_URL og/eller SUPABASE_SERVICE_ROLE_KEY i miljøet. Se .env.example.",
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
