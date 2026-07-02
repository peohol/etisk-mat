"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { buildSubstitutionFromSuggestion, type SubstitutionSuggestion } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import {
  getIngredientSubstitutionRepository,
  loadSubstitutionsForRecipe,
} from "@/lib/supabase/ingredient-substitution";
import { loadPipelineReference } from "@/data/published-recipes";
import { publishedRecipeViews } from "@/lib/recipe-data";

/*
 * Godkjenning av KI-foreslåtte byttealternativer (ADR 0124/0140), nå fra «Mangler»-siden (ADR 0152).
 * Manuell redigering av byttealternativer skjer direkte på oppskriftssidene; her godkjennes kun
 * agentforslag.
 */

// Gyldige alternativ-ingrediens-ider = samme korpus som visningen løser navn fra.
const VALID_INGREDIENT_IDS: ReadonlySet<string> = new Set<string>([
  ...matvaretabellenImport.ingredients.map((ingredient) => ingredient.id),
  ...loadPipelineReference().ingredientDrafts.map((ingredient) => ingredient.id),
]);

// Substitusjoner lagres på SAMME nøkkel som visningen leser fra (deterministisk fixture→uuid).
const mapRecipeId = createFixtureIdToUuidMapper();

export type SuggestionActionResult = { ok: true } | { ok: false; error: string };

/**
 * Godkjenn ETT agent-substitusjonsforslag: gjør det om til en persisterbar `IngredientSubstitution`.
 * Admin fester kilden (manual_entry) ved godkjenning; `provenanceRunId` sporer tilbake til
 * agent-kjøringen. Posisjon + alternativer valideres mot den VISTE oppskriften. Idempotent.
 */
export async function approveSuggestion(input: {
  recipeId: string;
  provenanceRunId: string;
  suggestion: SubstitutionSuggestion;
}): Promise<SuggestionActionResult> {
  await assertAdminAction();

  const recipeId = input.recipeId.trim();
  const position = input.suggestion?.recipeIngredientPosition;
  const provenanceRunId = input.provenanceRunId?.trim();
  if (recipeId.length === 0 || !provenanceRunId) {
    return { ok: false, error: "Ugyldig forslag (mangler oppskrift eller kjørings-id)." };
  }
  if (!Number.isInteger(position) || position < 0) {
    return { ok: false, error: "Ugyldig linjeposisjon i forslaget." };
  }
  const alternatives = Array.isArray(input.suggestion?.alternatives)
    ? input.suggestion.alternatives
    : [];
  if (alternatives.length === 0) {
    return { ok: false, error: "Forslaget har ingen alternativer." };
  }
  if (alternatives.some((alternative) => !VALID_INGREDIENT_IDS.has(alternative.ingredientId))) {
    return { ok: false, error: "Et foreslått alternativ finnes ikke i ingrediensregisteret." };
  }
  // Valider posisjonen mot den VISTE oppskriften (ikke en eldre kopi) – fanger en id/posisjon-umatch.
  const view = (await publishedRecipeViews()).find((candidate) => candidate.id === recipeId);
  if (!view) return { ok: false, error: "Fant ikke oppskriften forslaget gjelder." };
  if (position >= view.ingredients.length) {
    return { ok: false, error: "Forslagets linjeposisjon finnes ikke i oppskriften." };
  }

  const repo = getIngredientSubstitutionRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };

  const storageId = mapRecipeId(recipeId);
  // Idempotent: er samme kjøring + linje allerede lagret, er det et no-op.
  const existing = await loadSubstitutionsForRecipe(storageId);
  if (
    existing.some(
      (sub) => sub.provenanceRunId === provenanceRunId && sub.recipeIngredientPosition === position,
    )
  ) {
    return { ok: true };
  }
  try {
    const substitution = buildSubstitutionFromSuggestion(input.suggestion, {
      id: randomUUID(),
      recipeId: storageId,
      sourceId: randomUUID(),
      now: new Date().toISOString(),
      provenanceRunId,
      sourceTitle: "Agent-forslag, godkjent av admin",
    });
    await repo.addForRecipe(storageId, substitution);
  } catch {
    return { ok: false, error: "Klarte ikke å lagre det godkjente forslaget." };
  }

  revalidatePath("/admin/gaps");
  revalidatePath(`/oppskrifter/${encodeURIComponent(view.slug)}`);
  return { ok: true };
}
