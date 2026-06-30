"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { SupabaseIngredientRepository } from "@etisk-mat/repository";
import { isIngredientUsed } from "@/data/ingredient-registry";
import { publishedRecipes } from "@/lib/recipe-data";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const PAGE = "/admin/ingredient-registry";

/** Felles avslutning: revalidér siden og hopp tilbake med status-flagg for banneret. */
function finish(status: string): never {
  revalidatePath(PAGE);
  redirect(`${PAGE}?status=${status}`);
}

/**
 * Slett en ingrediens fra registeret (Supabase `ingredients`) – KUN når den ikke er i bruk i noen
 * oppskrift (ADR 0085). Ingredienser fjernes aldri automatisk; dette er en bevisst admin-handling.
 *
 * To vakter: (1) vi avviser tidlig og forklarende hvis en publisert oppskrift refererer ingrediensen,
 * og (2) databasens fremmednøkkel (`recipe_ingredients → ingredients`, uten cascade) blokkerer
 * uansett en sletting av en referert rad – fanges som «error». Skriving går via service_role.
 */
export async function deleteIngredientFromRegistry(formData: FormData): Promise<void> {
  await assertAdminAction();
  const ingredientId = String(formData.get("ingredientId") ?? "").trim();
  if (!ingredientId) finish("error");

  // Aldri slett en ingrediens som er i bruk – uansett hva klienten sendte. Leser de publiserte
  // oppskriftene LIVE fra DB (ADR 0142) så bruks-vakten gjelder det faktiske korpuset, ikke det
  // innebakte bundlet; degraderer til bundlet uten Supabase. (DB-FK blokkerer uansett en referert rad.)
  const recipes = await publishedRecipes();
  if (isIngredientUsed(ingredientId, recipes)) finish("inuse");

  const client = createSupabaseAdminClient();
  if (!client) finish("nostore");

  let outcome = "deleted";
  try {
    await SupabaseIngredientRepository.fromSupabaseClient(client).delete(ingredientId);
  } catch {
    // Bl.a. dersom en oppskrift i databasen fortsatt refererer ingrediensen (FK uten cascade),
    // eller ingrediensen allerede er borte. Generisk feil – detaljer logges ikke til klienten.
    outcome = "error";
  }
  finish(outcome);
}
