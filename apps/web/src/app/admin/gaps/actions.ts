"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { loadNewVersions } from "@/data/new-recipe-versions";
import { openLiveProjector } from "@/lib/live-projection";
import { assertAdminAction } from "@/lib/supabase/admin-auth";

/** Så lenge begynner vi på en ny oppskrift. Siden må rekke å svare før tidsgrensen på 60 s. */
const TIME_BUDGET_MS = 40_000;

/**
 * Viser den nye versjonen av alle oppskrifter som alt er synlige (ADR 0172). Rekker den ikke alle, står resten igjen i
 * lista, og redaktøren trykker en gang til. En oppskrift som feiler, stopper ikke de andre.
 */
export async function showNewVersions(): Promise<void> {
  await assertAdminAction();
  const project = openLiveProjector();
  const outcome = { vist: 0, feilet: 0, avbrutt: 0 };
  if (typeof project !== "string") {
    const deadline = Date.now() + TIME_BUDGET_MS;
    for (const { recipeId } of await loadNewVersions()) {
      if (Date.now() > deadline) break;
      const status = await project({ id: recipeId });
      outcome[status === "live_ok" ? "vist" : status === "live_error" ? "avbrutt" : "feilet"] += 1;
    }
  }
  revalidatePath("/", "layout");
  redirect(
    typeof project === "string"
      ? "/admin/gaps?stoppet=1"
      : `/admin/gaps?vist=${outcome.vist}&feilet=${outcome.feilet}&avbrutt=${outcome.avbrutt}`,
  );
}
