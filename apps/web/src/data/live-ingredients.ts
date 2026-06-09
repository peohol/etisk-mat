// Server-side lesing av ingredienser fra den ekte Supabase-databasen.
//
// VIKTIG: Denne modulen bruker service-role-klienten (omgår RLS) og skal ALDRI importeres fra en
// klientkomponent ("use client"). Den importeres kun fra server-komponenter (sider uten "use client").
// En defensiv guard kaster hvis den ved et uhell kjøres i nettleseren.
//
// Når miljøvariablene ikke er satt (f.eks. lokalt eller i CI uten secrets), returneres `not_configured`
// slik at siden viser en tydelig melding i stedet for å feile. Reelle feil fanges og rapporteres pent.

import type { Ingredient } from "@etisk-mat/domain";
import { createSupabaseServerClient, SupabaseIngredientRepository } from "@etisk-mat/repository";

export type LiveIngredientsResult =
  | { status: "not_configured" }
  | { status: "error"; message: string }
  | { status: "ok"; ingredients: Ingredient[] };

/** Leser alle ingredienser fra databasen. Kaster aldri – returnerer en forklarende tilstand. */
export async function getLiveIngredients(): Promise<LiveIngredientsResult> {
  if (typeof window !== "undefined") {
    throw new Error("getLiveIngredients er kun server-side (service-role).");
  }

  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return { status: "not_configured" };
  }

  try {
    const client = createSupabaseServerClient();
    const repository = SupabaseIngredientRepository.fromSupabaseClient(client);
    const ingredients = await repository.list();
    // Deterministisk visningsrekkefølge (norsk sortering på navn).
    ingredients.sort((a, b) => a.canonicalName.localeCompare(b.canonicalName, "nb"));
    return { status: "ok", ingredients };
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : String(error) };
  }
}
