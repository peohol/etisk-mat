"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { buildIngredientSubstitution } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getIngredientSubstitutionRepository } from "@/lib/supabase/ingredient-substitution";
import { loadPublishedPipelineData } from "@/data/published-recipes";

// Gyldige alternativ-ingrediens-ider = samme korpus som visningen løser navn fra (Matvaretabellen +
// pipeline-utkast). En ukjent id ville ellers blitt lagret og rendret som en rå id (Codex P2).
const VALID_INGREDIENT_IDS: ReadonlySet<string> = new Set<string>([
  ...matvaretabellenImport.ingredients.map((ingredient) => ingredient.id),
  ...loadPublishedPipelineData().ingredientDrafts.map((ingredient) => ingredient.id),
]);

// Standard kilde/confidence for admin-innlagte substitusjoner. Provenance er ikke-forhandlelig
// (prinsipp 1), men admin skal jobbe med oppskrifter/ingredienser – ikke med kilde-plumbing – så vi
// setter en manual_entry-kilde automatisk. Confidence er moderat som standard.
const ADMIN_SOURCE_TITLE = "Manuell admin-vurdering";
const ADMIN_DEFAULT_CONFIDENCE = 0.7;

export type SubstitutionActionResult = { ok: true } | { ok: false; error: string };

/**
 * Lagre én substitusjon for en oppskriftslinje (ADR 0124): linjen + ett eller flere erstatnings-
 * alternativer (valgt via søk i admin-flaten) + valgfri begrunnelse. id/kilde/tidsstempler settes
 * server-side. Samtidighetstrygt append (én rad). Returnerer et resultat klienten viser inline.
 */
export async function saveSubstitution(input: {
  recipeId: string;
  position: number;
  alternativeIds: string[];
  rationale?: string;
}): Promise<SubstitutionActionResult> {
  await assertAdminAction();

  const recipeId = input.recipeId.trim();
  const position = input.position;
  // Trim, fjern tomme, dedupliser – bevar rekkefølgen brukeren la dem til i.
  const seen = new Set<string>();
  const alternativeIds: string[] = [];
  for (const raw of input.alternativeIds ?? []) {
    const id = raw.trim();
    if (id.length === 0 || seen.has(id)) continue;
    seen.add(id);
    alternativeIds.push(id);
  }

  if (recipeId.length === 0 || !Number.isInteger(position) || position < 0) {
    return { ok: false, error: "Ugyldig oppskrift eller linje." };
  }
  if (alternativeIds.length === 0) {
    return { ok: false, error: "Velg minst én substitutt-ingrediens." };
  }
  if (alternativeIds.some((id) => !VALID_INGREDIENT_IDS.has(id))) {
    return { ok: false, error: "En valgt ingrediens finnes ikke i ingrediensregisteret." };
  }

  const repo = getIngredientSubstitutionRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };

  try {
    const substitution = buildIngredientSubstitution(
      {
        recipeId,
        recipeIngredientPosition: position,
        alternatives: alternativeIds.map((ingredientId) => ({ ingredientId })),
        ...(input.rationale && input.rationale.trim().length > 0
          ? { rationale: input.rationale }
          : {}),
        confidence: ADMIN_DEFAULT_CONFIDENCE,
        sourceTitle: ADMIN_SOURCE_TITLE,
      },
      { id: randomUUID(), sourceId: randomUUID(), now: new Date().toISOString() },
    );
    await repo.addForRecipe(recipeId, substitution);
  } catch {
    return { ok: false, error: "Klarte ikke å lagre. Sjekk at linjen finnes i oppskriften." };
  }

  revalidatePath("/admin/substitutions");
  return { ok: true };
}

/** Fjern én substitusjon (les hele settet, filtrer ut id-en, skriv resten tilbake). */
export async function deleteSubstitution(input: {
  recipeId: string;
  substitutionId: string;
}): Promise<SubstitutionActionResult> {
  await assertAdminAction();
  const repo = getIngredientSubstitutionRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };
  try {
    const existing = await repo.listByRecipe(input.recipeId);
    await repo.replaceForRecipe(
      input.recipeId,
      existing.filter((substitution) => substitution.id !== input.substitutionId),
    );
  } catch {
    return { ok: false, error: "Klarte ikke å fjerne substitusjonen." };
  }
  revalidatePath("/admin/substitutions");
  return { ok: true };
}
