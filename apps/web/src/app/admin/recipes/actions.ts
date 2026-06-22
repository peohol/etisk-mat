"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { RecipeVisibilityState } from "@etisk-mat/domain";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getRecipeAdminStateRepository } from "@/lib/supabase/recipe-admin-state";

const PAGE = "/admin/recipes";

/** Felles avslutning: revalidér admin-siden + de offentlige visningene, og hopp tilbake med status. */
function finish(status: string): never {
  revalidatePath(PAGE);
  // De offentlige visningene filtrerer på overlegget per forespørsel; nullstill ev. rute-cache.
  revalidatePath("/oppskrifter");
  revalidatePath("/");
  redirect(`${PAGE}?status=${status}`);
}

/** Sett (eller erstatt) skjul/slett-tilstanden for én oppskrift (ADR 0085). */
async function setRecipeState(slug: string, state: RecipeVisibilityState): Promise<never> {
  if (!slug) finish("error");
  const repo = getRecipeAdminStateRepository();
  if (!repo) finish("nostore");

  let outcome: string = state;
  try {
    // Bevar opprinnelig createdAt på tvers av tilstandsbytter (f.eks. skjult → slettet); upsert
    // skriver hele raden, så vi leser eksisterende post først og setter kun updatedAt på nytt.
    const existing = await repo.findBySlug(slug);
    const now = new Date().toISOString();
    await repo.setState({
      recipeSlug: slug,
      state,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    });
  } catch {
    outcome = "error";
  }
  finish(outcome);
}

/** Skjul en oppskrift (reversibelt – kan gjenopprettes). */
export async function hideRecipe(formData: FormData): Promise<void> {
  await assertAdminAction();
  await setRecipeState(String(formData.get("recipeSlug") ?? "").trim(), "hidden");
}

/** Slett en oppskrift permanent (kan IKKE gjenopprettes fra flaten). */
export async function deleteRecipe(formData: FormData): Promise<void> {
  await assertAdminAction();
  await setRecipeState(String(formData.get("recipeSlug") ?? "").trim(), "deleted");
}

/** Gjenopprett en skjult oppskrift (fjern overlegget). Permanent slettede kan ikke gjenopprettes. */
export async function restoreRecipe(formData: FormData): Promise<void> {
  await assertAdminAction();
  const slug = String(formData.get("recipeSlug") ?? "").trim();
  if (!slug) finish("error");
  const repo = getRecipeAdminStateRepository();
  if (!repo) finish("nostore");

  let outcome = "restored";
  try {
    const current = await repo.findBySlug(slug);
    if (current?.state === "deleted") {
      // Permanent sletting er bevisst irreversibel fra flaten.
      outcome = "permanent";
    } else {
      await repo.deleteBySlug(slug);
    }
  } catch {
    outcome = "error";
  }
  finish(outcome);
}
