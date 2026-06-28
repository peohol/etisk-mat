"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { IngredientReviewDecisionType } from "@etisk-mat/domain";
import { buildIngredientReviewDecision, matchIdForDecision } from "@/data/ingredient-review";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getIngredientReviewRepository } from "@/lib/supabase/ingredient-review";

const QUEUE_PATH = "/admin/ingredients";

/** Felles avslutning: revalidér køen og hopp tilbake med status-flagg for banneret. */
function finish(status: string): never {
  revalidatePath(QUEUE_PATH);
  redirect(`${QUEUE_PATH}?status=${status}`);
}

/**
 * Avgi (eller erstatt) admins review-beslutning for ett ingrediens-utkast (ADR 0066). `decision` og
 * eventuell `matchedIngredientId` kommer fra skjemaet; id-en settes server-side (UUID), aldri fra
 * klienten. Skriver til Supabase via service_role (uautentisert admin foreløpig). Én beslutning per
 * ingrediens – en ny erstatter den forrige (upsert).
 */
export async function decideIngredient(formData: FormData): Promise<void> {
  await assertAdminAction();
  const ingredientId = String(formData.get("ingredientId") ?? "").trim();
  const decisionRaw = String(formData.get("decision") ?? "");
  const notes = String(formData.get("notes") ?? "");

  const decision = IngredientReviewDecisionType.safeParse(decisionRaw);
  if (!ingredientId || !decision.success) finish("error");

  // Match-nedtrekket deler skjema med «godkjenn som ny»/«avvis»: ignorer et stale valg når
  // beslutningen ikke er matched_existing, ellers ville Zod avvist en ikke-match med match (Codex P2).
  const matchedIngredientId = matchIdForDecision(
    decision.data,
    String(formData.get("matchedIngredientId") ?? ""),
  );

  // matched_existing uten valgt match: gi en tydelig egen feil (ellers ville Zod kastet generisk).
  if (decision.data === "matched_existing" && matchedIngredientId.trim() === "") {
    finish("nomatch");
  }

  const repo = getIngredientReviewRepository();
  if (!repo) finish("nostore");

  let outcome = "ok";
  try {
    const built = buildIngredientReviewDecision(
      { ingredientId, decision: decision.data, matchedIngredientId, notes },
      { id: randomUUID(), now: new Date().toISOString() },
    );
    await repo.upsert(built);
  } catch {
    outcome = "error";
  }
  finish(outcome);
}

/** Angre en beslutning: legg utkastet tilbake i køen (sletter Supabase-raden for ingrediensen). */
export async function undoDecision(formData: FormData): Promise<void> {
  await assertAdminAction();
  const ingredientId = String(formData.get("ingredientId") ?? "").trim();
  const repo = getIngredientReviewRepository();
  if (!ingredientId || !repo) finish("error");

  let outcome = "undone";
  try {
    await repo.deleteByIngredient(ingredientId);
  } catch {
    outcome = "error";
  }
  finish(outcome);
}
