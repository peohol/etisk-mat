import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Server-only Supabase-klient med service_role – OMGÅR RLS. Brukes KUN til privilegerte
 * server-operasjoner som kontosletting (auth.admin). MÅ aldri importeres i klient-komponenter eller
 * eksponeres til nettleseren. Returnerer null når miljøvariablene mangler.
 */
export function createSupabaseAdminClient(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) return null;
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
