"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { RecipeReviewDecisionType } from "@etisk-mat/domain";
import { buildRecipeReviewDecision, isCandidateAwaitingReview } from "@/data/recipe-review";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getRecipeReviewRepository } from "@/lib/supabase/recipe-review";

/** Felles avslutning: revalidér køen + detaljsiden og hopp tilbake til kandidaten med status-flagg. */
function finish(candidateId: string, status: string): never {
  revalidatePath("/admin/pipeline");
  revalidatePath(`/admin/pipeline/${candidateId}`);
  // Forsiden er ISR-bufret (revalidate=300); de øvrige oppskriftsflatene er force-dynamic. Tøm
  // forsidebufferen så en godkjent/forkastet oppskrift slår igjennom uten å vente på ny deploy (ADR 0082).
  revalidatePath("/");
  redirect(`/admin/pipeline/${candidateId}?status=${status}`);
}

/**
 * Avgi (eller erstatt) admins review-beslutning for én oppskriftskandidat (ADR 0082). `decision`
 * (approved/rejected) og eventuelle `notes` kommer fra skjemaet; id-en settes server-side (UUID),
 * aldri fra klienten. Skriver til Supabase via service_role (uautentisert admin foreløpig). Én
 * beslutning per kandidat – en ny erstatter den forrige (upsert).
 */
export async function decideRecipe(formData: FormData): Promise<void> {
  await assertAdminAction();
  const candidateId = String(formData.get("candidateId") ?? "").trim();
  const decisionRaw = String(formData.get("decision") ?? "");
  const notes = String(formData.get("notes") ?? "");

  const decision = RecipeReviewDecisionType.safeParse(decisionRaw);
  if (!candidateId || !decision.success) finish(candidateId, "error");

  // Avvis utdaterte/manipulerte skjemaer: kandidaten må fortsatt stå til vurdering i fil-køen, ellers
  // ville vi lagret en skjult/foreldreløs beslutning et senere pipeline-steg kunne konsumere (Codex P2).
  if (!isCandidateAwaitingReview(candidateId)) finish(candidateId, "stale");

  const repo = getRecipeReviewRepository();
  if (!repo) finish(candidateId, "nostore");

  let outcome = "ok";
  try {
    const built = buildRecipeReviewDecision(
      { candidateId, decision: decision.data, notes },
      { id: randomUUID(), now: new Date().toISOString() },
    );
    await repo.upsert(built);
  } catch {
    outcome = "error";
  }
  finish(candidateId, outcome);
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
