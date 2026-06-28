"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { buildIngredientSubstitution, type IngredientSubstitution } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getIngredientSubstitutionRepository } from "@/lib/supabase/ingredient-substitution";
import { loadPublishedPipelineData } from "@/data/published-recipes";

// Gyldige alternativ-ingrediens-ider = samme korpus som visningen løser navn fra (Matvaretabellen +
// pipeline-utkast). En alternativ-id som ikke finnes her ville ellers blitt lagret og rendret som en
// rå id (Codex P2). Bygges én gang.
const VALID_INGREDIENT_IDS: ReadonlySet<string> = new Set<string>([
  ...matvaretabellenImport.ingredients.map((ingredient) => ingredient.id),
  ...loadPublishedPipelineData().ingredientDrafts.map((ingredient) => ingredient.id),
]);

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
  // Alternativ-id-ene må finnes i korpuset, ellers lagres en uoppløselig id (Codex P2).
  if (alternatives.some((alt) => !VALID_INGREDIENT_IDS.has(alt.ingredientId))) finish("unknownalt");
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
    // Samtidighetstrygt append (Codex P2): én rad settes inn atomisk, ingen les-endre-skriv som kunne
    // overskrive en parallell innsending.
    await repo.addForRecipe(recipeId, substitution);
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
