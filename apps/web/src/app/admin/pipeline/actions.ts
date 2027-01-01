"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { loadRecipeDataGaps } from "@/data/recipe-readiness";
import {
  RecipeReviewDecisionType,
  hasServingRole,
  openBlockerIssues,
  type RecipeVisibilityRequest,
} from "@etisk-mat/domain";
import {
  buildRecipeReviewDecision,
  isCandidateAwaitingReview,
  loadCandidateRecipe,
} from "@/data/recipe-review";
import { checkRecipeDecision } from "@/data/recipe-decision-override";
import { openLiveProjector } from "@/lib/live-projection";
import { changeRecipeVisibility } from "@/lib/recipe-visibility-change";
import { loadReviewIssuesForCandidate } from "@/data/review-issue";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getRecipeReviewRepository } from "@/lib/supabase/recipe-review";

/**
 * Felles avslutning: revalidér køen + detaljsiden og hopp tilbake til kandidaten med status-flagg.
 * `opts.anchor` scroller til riktig seksjon så tilbakemeldingen vises der handlingen skjedde.
 */
function finish(candidateId: string, status: string, opts: { anchor?: string } = {}): never {
  revalidatePath("/admin/gaps");
  revalidatePath(`/admin/pipeline/${candidateId}`);
  // Forsiden er ISR-bufret (revalidate=300); de øvrige oppskriftsflatene er force-dynamic. Tøm
  // forsidebufferen så en godkjent/forkastet oppskrift slår igjennom uten å vente på ny deploy (ADR 0082).
  revalidatePath("/");
  const anchor = opts.anchor ? `#${opts.anchor}` : "";
  redirect(`/admin/pipeline/${candidateId}?status=${status}${anchor}`);
}

/**
 * Redaktørens beslutning for én oppskriftskandidat (ADR 0082/0148/0189): «Forkast», eller en bevisst
 * overstyring av publiseringskontrollen («Overstyr og publiser likevel»). Vanlig «Godkjenn» er avviklet;
 * `checkRecipeDecision` avviser en godkjenning uten eksplisitt `overrideBlockers=1`. Overstyringen
 * føres i notatet. id-en settes server-side.
 */
export async function decideRecipe(formData: FormData): Promise<void> {
  await assertAdminAction();
  const candidateId = String(formData.get("candidateId") ?? "").trim();
  const decision = RecipeReviewDecisionType.safeParse(String(formData.get("decision") ?? ""));
  if (!candidateId || !decision.success) finish(candidateId, "error");

  // Avvis utdaterte/manipulerte skjemaer: kandidaten må fortsatt stå til vurdering i fil-køen, ellers
  // ville vi lagret en skjult/foreldreløs beslutning et senere pipeline-steg kunne konsumere (Codex P2).
  if (!isCandidateAwaitingReview(candidateId)) finish(candidateId, "stale");

  // Åpne blokkere leses fra selve issue-artefaktet, ikke fra Supabase-resolusjonene: en lagret, men
  // ikke-anvendt resolusjon endrer ikke fila før neste kjøring (Codex P1).
  const check = checkRecipeDecision({
    decision: decision.data,
    overrideRequested: String(formData.get("overrideBlockers") ?? "") === "1",
    openBlockerCount:
      decision.data === "approved"
        ? openBlockerIssues(loadReviewIssuesForCandidate(candidateId)).length
        : 0,
    hasServingRole: hasServingRole(loadCandidateRecipe(candidateId) ?? {}),
  });
  if (!check.ok) finish(candidateId, check.status);

  const repo = getRecipeReviewRepository();
  if (!repo) finish(candidateId, "nostore");

  let outcome = "ok";
  try {
    const notes = String(formData.get("notes") ?? "");
    const built = buildRecipeReviewDecision(
      {
        candidateId,
        decision: decision.data,
        notes: check.marker ? (notes ? `${check.marker} ${notes}` : check.marker) : notes,
      },
      { id: randomUUID(), now: new Date().toISOString() },
    );
    await repo.upsert(built);
  } catch {
    outcome = "error";
  }
  finish(candidateId, outcome);
}

/**
 * «Gjør synlig på nettstedet» (ADR 0172): projiser ÉN ferdig publisert oppskrift til den live
 * katalogen (Supabase) med ett klikk, så en ikke-teknisk redaktør slipper den manuelle seed-workflowen.
 * Gjenbruker seed-logikken (`projectPublishedRecipe`), arver dev-seed-vaktene
 * (`evaluateLiveProjectionGuard`) og upserter KUN denne oppskriften – andre live oppskrifter er urørt.
 * Krav: oppskriften og underoppskriftene i den må være klare for katalogen (`catalogReadiness`, ADR 0157),
 * ellers ville en senere avstemmende seed slettet den igjen. Utfallet vises på menneskelig norsk.
 */
export async function makeRecipeLive(formData: FormData): Promise<void> {
  await assertAdminAction();
  const candidateId = String(formData.get("candidateId") ?? "").trim();
  // `finish` returnerer `never` (redirect), så disse tidlige utgangene narrower `recipe`/`client` under.
  if (!candidateId) finish(candidateId, "live_error", { anchor: "synlighet" });

  const recipe = loadCandidateRecipe(candidateId);
  if (!recipe) finish(candidateId, "live_error", { anchor: "synlighet" });

  // Publiseringsklar (ADR 0190): alle ingrediensene må ha data på plass (eller være avklart som «ikke
  // aktuelt») før oppskriften vises. Siden skjuler knappen da, men handlingen sjekker selv også.
  if ((await loadRecipeDataGaps(candidateId)).length > 0) {
    finish(candidateId, "live_waiting_data", { anchor: "synlighet" });
  }

  const project = openLiveProjector();
  finish(candidateId, typeof project === "string" ? project : await project(recipe), {
    anchor: "synlighet",
  });
}

/** Er oppskriften slettet permanent, sier siden det selv. */
const VISIBILITY_REFUSAL_STATUS = {
  deleted: "live_changed",
  stale: "live_stale",
  no_database: "live_nostore",
} as const;

/**
 * Skjul en oppskrift som vises på nettstedet, eller vis den igjen (#612). Å vise den igjen henter tilbake versjonen som
 * alt var godkjent og synlig. En nyere versjon må fortsatt gjennom «Gjør synlig» og kravene der (ADR 0190).
 */
async function changeVisibility(
  formData: FormData,
  request: RecipeVisibilityRequest,
): Promise<never> {
  await assertAdminAction();
  const candidateId = String(formData.get("candidateId") ?? "").trim();
  const recipe = loadCandidateRecipe(candidateId);
  if (!recipe) finish(candidateId, "live_error", { anchor: "synlighet" });
  // Siden viser selv om oppskriften nå er synlig, skjult eller slettet, så den trenger bare å vite om noe gikk galt.
  let status = "live_error";
  try {
    const change = await changeRecipeVisibility(recipe.slug, request);
    status = change.ok ? "live_changed" : VISIBILITY_REFUSAL_STATUS[change.code];
  } catch (error) {
    console.error(`[synlighet] kunne ikke endre «${recipe.slug}»:`, error);
  }
  finish(candidateId, status, { anchor: "synlighet" });
}

export async function hideRecipe(formData: FormData): Promise<void> {
  await changeVisibility(formData, { action: "hide" });
}

export async function showRecipeAgain(formData: FormData): Promise<void> {
  await changeVisibility(formData, {
    action: "restore",
    hiddenAt: String(formData.get("hiddenAt") ?? ""),
  });
}

/** Angre en beslutning: legg kandidaten tilbake i køen (sletter Supabase-raden for kandidaten). */
export async function undoRecipeDecision(formData: FormData): Promise<void> {
  await assertAdminAction();
  const candidateId = String(formData.get("candidateId") ?? "").trim();
  const repo = getRecipeReviewRepository();
  if (!candidateId || !repo) finish(candidateId, "error");

  let outcome = "undone";
  try {
    await repo.deleteByCandidate(candidateId);
  } catch {
    outcome = "error";
  }
  finish(candidateId, outcome);
}
