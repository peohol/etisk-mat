import "server-only";
import { revalidatePath } from "next/cache";
import type {
  RecipeVisibilityAuditEntry,
  RecipeVisibilityChange,
  RecipeVisibilityRequest,
} from "@etisk-mat/domain";
import { getRecipeAdminStateRepository } from "@/lib/supabase/recipe-admin-state";
import { getAuthenticatedUser } from "@/lib/supabase/server";

/** Best-effort innlogget admin-e-post (for provenans), eller `undefined`. Kaster aldri. */
export async function adminActor(): Promise<string | undefined> {
  return getAuthenticatedUser()
    .then((user) => user?.email ?? undefined)
    .catch(() => undefined);
}

/** Revalider alle flater som viser oppskriften. */
export function revalidateRecipe(slug: string): void {
  revalidatePath(`/oppskrifter/${encodeURIComponent(slug)}`);
  revalidatePath(`/oppskrifter/${encodeURIComponent(slug)}/cook`);
  revalidatePath("/oppskrifter");
  revalidatePath("/sok");
  revalidatePath("/");
}

/**
 * Skjul, vis igjen eller slett en oppskrift (ADR 0085, #612). Alle flatene i admin går hit, så regelen og historikken er
 * de samme overalt. Oppskriften selv røres ikke, og en skjult oppskrift kommer tilbake i den versjonen som var synlig.
 * Kalleren har kontrollert tilgangen. Kaster når databasen svikter.
 */
export async function changeRecipeVisibility(
  slug: string,
  request: RecipeVisibilityRequest,
  note?: string,
): Promise<RecipeVisibilityChange | { ok: false; code: "no_database" }> {
  const repo = getRecipeAdminStateRepository();
  if (!repo) return { ok: false, code: "no_database" };
  const result = await repo.change({ ...request, slug, actor: await adminActor(), note });
  revalidateRecipe(slug);
  return result;
}

/** Når oppskriften er skjult og vist igjen, nyeste først. Tom når historikken ikke kan leses. */
export async function loadRecipeVisibilityHistory(
  slug: string,
): Promise<RecipeVisibilityAuditEntry[]> {
  try {
    return (await getRecipeAdminStateRepository()?.history(slug)) ?? [];
  } catch (error) {
    console.error("Feil ved lesing av synlighetshistorikken:", error);
    return [];
  }
}
