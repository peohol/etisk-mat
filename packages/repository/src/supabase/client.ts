import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";

export type { SupabaseClient };

/** Eksplisitte credentials. Utelatt verdi faller tilbake på `process.env`. */
export interface SupabaseServerCredentials {
  /** Default: `SUPABASE_URL` ?? `NEXT_PUBLIC_SUPABASE_URL` fra `process.env`. */
  url?: string;
  /** Default: `SUPABASE_SERVICE_ROLE_KEY` fra `process.env`. */
  serviceRoleKey?: string;
}

/**
 * Oppretter en SERVER-SIDE Supabase-klient med service-role-nøkkel.
 *
 * ADVARSEL: service-role omgår RLS. Denne klienten skal ALDRI brukes i
 * browser/klient-komponenter. Kun server-side, via repository-laget.
 *
 * Bruker eksplisitte `credentials` hvis oppgitt, ellers leses miljøvariabler ved kall (ikke ved
 * import). Å kunne oppgi credentials eksplisitt lar kallere (f.eks. dev-seeden) koble til SAMME
 * target som en sikkerhetsguard ble evaluert mot, i stedet for det `process.env` tilfeldigvis peker
 * på. Kobler ikke til før den faktisk brukes. Kaster RepositoryError hvis nødvendige verdier mangler.
 */
export function createSupabaseServerClient(
  credentials: SupabaseServerCredentials = {},
): SupabaseClient {
  const url = credentials.url ?? process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = credentials.serviceRoleKey ?? process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new RepositoryError(
      "Mangler SUPABASE_URL og/eller SUPABASE_SERVICE_ROLE_KEY (oppgitt eksplisitt eller i miljøet). Se .env.example.",
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
