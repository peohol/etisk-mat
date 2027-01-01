"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { loadNewVersions } from "@/data/new-recipe-versions";
import { loadRecipesNotLive } from "@/data/ready-for-catalog";
import { openLiveProjector } from "@/lib/live-projection";
import { assertAdminAction } from "@/lib/supabase/admin-auth";

/** Så lenge begynner vi på en ny oppskrift. Siden må rekke å svare før tidsgrensen på 60 s. */
const TIME_BUDGET_MS = 40_000;

/**
 * Det redaktøren kan vise samlet (ADR 0172): nye versjoner av oppskrifter som alt er synlige, eller oppskrifter som er
 * klare og ikke synlige ennå.
 */
const SHOWABLE = {
  versjoner: loadNewVersions,
  nye: async () => (await loadRecipesNotLive()).ready,
};

/**
 * Viser oppskriftene som sto i lista da redaktøren trykket, og som fortsatt er klare. Det som er blitt klart etterpå, har
 * redaktøren ikke sett, og det venter til neste gang. Rekker den ikke alle, står resten igjen, og redaktøren trykker en gang til.
 * En oppskrift som feiler, stopper ikke de andre.
 */
async function showListed(kind: keyof typeof SHOWABLE, formData: FormData): Promise<never> {
  await assertAdminAction();
  const listed = new Set(formData.getAll("oppskrift"));
  const project = openLiveProjector();
  const outcome = { vist: 0, feilet: 0, avbrutt: 0, gjenstar: 0 };
  if (typeof project !== "string") {
    const deadline = Date.now() + TIME_BUDGET_MS;
    const recipes = (await SHOWABLE[kind]()).filter(({ recipeId }) => listed.has(recipeId));
    for (const [index, { recipeId }] of recipes.entries()) {
      if (Date.now() > deadline) {
        outcome.gjenstar = recipes.length - index;
        break;
      }
      const status = await project({ id: recipeId });
      outcome[status === "live_ok" ? "vist" : status === "live_error" ? "avbrutt" : "feilet"] += 1;
    }
  }
  revalidatePath("/", "layout");
  redirect(
    typeof project === "string"
      ? "/admin/gaps?stoppet=1"
      : `/admin/gaps?liste=${kind}&vist=${outcome.vist}&feilet=${outcome.feilet}&avbrutt=${outcome.avbrutt}&gjenstar=${outcome.gjenstar}`,
  );
}

export async function showNewVersions(formData: FormData): Promise<void> {
  await showListed("versjoner", formData);
}

export async function showReadyRecipes(formData: FormData): Promise<void> {
  await showListed("nye", formData);
}
