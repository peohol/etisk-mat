"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { buildIngredientSubstitution, type IngredientSubstitution } from "@etisk-mat/domain";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getIngredientSubstitutionRepository } from "@/lib/supabase/ingredient-substitution";

/** Felles avslutning: revalidér admin-siden og hopp tilbake med status-flagg. */
function finish(status: string): never {
  revalidatePath("/admin/substitutions");
  redirect(`/admin/substitutions?status=${status}`);
}

/** Parser «ing-a, ing-b»-feltet til alternativ-objekter (trimmet, tomme fjernet, deduplisert). */
function parseAlternatives(raw: string): { ingredientId: string }[] {
  const seen = new Set<string>();
  const out: { ingredientId: string }[] = [];
  for (const part of raw.split(",")) {
    const ingredientId = part.trim();
    if (ingredientId.length === 0 || seen.has(ingredientId)) continue;
    seen.add(ingredientId);
    out.push({ ingredientId });
  }
  return out;
}

/**
 * Legg til en substitusjon for en oppskriftslinje (ADR 0124). recipeId må være en DB-oppskrift (uuid);
 * id/kilde-id/tidsstempler settes server-side. Eksisterende substitusjoner for oppskriften leses og
 * skrives tilbake sammen med den nye (repo-laget erstatter hele settet atomisk).
 */
export async function addSubstitution(formData: FormData): Promise<void> {
  await assertAdminAction();

  const recipeId = String(formData.get("recipeId") ?? "").trim();
  const positionRaw = String(formData.get("position") ?? "").trim();
  const alternativesRaw = String(formData.get("alternatives") ?? "");
  const rationale = String(formData.get("rationale") ?? "");
  const confidenceRaw = String(formData.get("confidence") ?? "").trim();
  const sourceTitle = String(formData.get("sourceTitle") ?? "");
  const sourceUrl = String(formData.get("sourceUrl") ?? "");

  const position = Number(positionRaw);
  const confidence = Number(confidenceRaw);
  const alternatives = parseAlternatives(alternativesRaw);

  if (recipeId.length === 0 || !Number.isInteger(position) || position < 0) finish("invalid");
  if (alternatives.length === 0) finish("noalts");
  if (sourceTitle.trim().length === 0) finish("nosource");
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) finish("invalid");

  const repo = getIngredientSubstitutionRepository();
  if (!repo) finish("nostore");

  let substitution: IngredientSubstitution | undefined;
  try {
    substitution = buildIngredientSubstitution(
      {
        recipeId,
        recipeIngredientPosition: position,
        alternatives,
        rationale,
        confidence,
        sourceTitle,
        sourceUrl,
      },
      { id: randomUUID(), sourceId: randomUUID(), now: new Date().toISOString() },
    );
  } catch {
    finish("invalid");
  }
  if (!substitution) finish("invalid");

  try {
    const existing = await repo.listByRecipe(recipeId);
    await repo.replaceForRecipe(recipeId, [...existing, substitution]);
  } catch {
    finish("error");
  }
  finish("ok");
}

/** Fjern ALLE substitusjoner for en oppskrift (erstatter settet med tomt). */
export async function clearSubstitutionsForRecipe(formData: FormData): Promise<void> {
  await assertAdminAction();
  const recipeId = String(formData.get("recipeId") ?? "").trim();
  if (recipeId.length === 0) finish("invalid");

  const repo = getIngredientSubstitutionRepository();
  if (!repo) finish("nostore");

  try {
    await repo.replaceForRecipe(recipeId, []);
  } catch {
    finish("error");
  }
  finish("cleared");
}
