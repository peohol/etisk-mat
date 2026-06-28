import type { Recipe } from "@etisk-mat/domain";
import { SupabaseRecipeRepository } from "@etisk-mat/repository";
import { createSupabaseAdminClient } from "./admin";

/**
 * Lesehjelper for oppskriftene som faktisk ligger i Supabase (`recipes`), via service-role. Brukes av
 * admin-flater som må skrive per-oppskrift-data (f.eks. substitusjoner) – skriving krever at oppskriften
 * finnes i DB (FK + RPC-validering), så admin må velge blant DB-oppskriftene, ikke de innbakte. Tom
 * liste når Supabase mangler eller kallet feiler – kaster aldri.
 */
export async function loadDbRecipes(): Promise<Recipe[]> {
  const client = createSupabaseAdminClient();
  if (!client) return [];
  try {
    return await SupabaseRecipeRepository.fromSupabaseClient(client).list();
  } catch {
    return [];
  }
}
