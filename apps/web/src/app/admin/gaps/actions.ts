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
 * klare og ikke synlige ennå. Lista leses på nytt når det trykkes, så bare det som er klart da, blir vist.
 */
const SHOWABLE = {
  versjoner: loadNewVersions,
  nye: async () => (await loadRecipesNotLive()).ready,
};

/**
 * Viser alle oppskriftene i den ene lista. Rekker den ikke alle, står resten igjen, og redaktøren trykker en gang til.
 * En oppskrift som feiler, stopper ikke de andre.
 */
async function showAll(kind: keyof typeof SHOWABLE): Promise<never> {
  await assertAdminAction();
  const project = openLiveProjector();
  const outcome = { vist: 0, feilet: 0, avbrutt: 0 };
  if (typeof project !== "string") {
    const deadline = Date.now() + TIME_BUDGET_MS;
    for (const { recipeId } of await SHOWABLE[kind]()) {
      if (Date.now() > deadline) break;
      const status = await project({ id: recipeId });
      outcome[status === "live_ok" ? "vist" : status === "live_error" ? "avbrutt" : "feilet"] += 1;
    }
  }
  revalidatePath("/", "layout");
  redirect(
    typeof project === "string"
      ? "/admin/gaps?stoppet=1"
      : `/admin/gaps?liste=${kind}&vist=${outcome.vist}&feilet=${outcome.feilet}&avbrutt=${outcome.avbrutt}`,
  );
}

export async function showNewVersions(): Promise<void> {
  await showAll("versjoner");
}

export async function showReadyRecipes(): Promise<void> {
  await showAll("nye");
}
