"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import {
  buildIngredientSubstitution,
  buildSubstitutionFromSuggestion,
  type SubstitutionSuggestion,
} from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import {
  getIngredientSubstitutionRepository,
  loadSubstitutionsForRecipe,
} from "@/lib/supabase/ingredient-substitution";
import { loadStaticPipelineData } from "@/data/published-recipes";
import { publishedRecipeViews } from "@/lib/recipe-data";

// Gyldige alternativ-ingrediens-ider = samme korpus som visningen løser navn fra (Matvaretabellen +
// pipeline-utkast). En ukjent id ville ellers blitt lagret og rendret som en rå id (Codex P2).
const VALID_INGREDIENT_IDS: ReadonlySet<string> = new Set<string>([
  ...matvaretabellenImport.ingredients.map((ingredient) => ingredient.id),
  ...loadStaticPipelineData().ingredientDrafts.map((ingredient) => ingredient.id),
]);

// Standard kilde/confidence for admin-innlagte substitusjoner. Provenance er ikke-forhandlelig
// (prinsipp 1), men admin skal jobbe med oppskrifter/ingredienser – ikke med kilde-plumbing – så vi
// setter en manual_entry-kilde automatisk. Confidence er moderat som standard.
const ADMIN_SOURCE_TITLE = "Manuell admin-vurdering";
const ADMIN_DEFAULT_CONFIDENCE = 0.7;

// Substitusjoner lagres på SAMME nøkkel som visningen leser fra: den deterministiske fixture→uuid-en
// (live-substitutions/live-ratings). recipeId fra klienten er den VISTE oppskriftens id (fixture).
const mapRecipeId = createFixtureIdToUuidMapper();

export type SubstitutionActionResult = { ok: true } | { ok: false; error: string };

/** Antall ingredienslinjer i den VISTE oppskriften (kilde for posisjon-validering), eller null. */
async function lineCountForRecipe(recipeFixtureId: string): Promise<number | null> {
  const view = (await publishedRecipeViews()).find((candidate) => candidate.id === recipeFixtureId);
  return view ? view.ingredients.length : null;
}

/**
 * Lagre én substitusjon for en oppskriftslinje (ADR 0124): linjen + ett eller flere erstatnings-
 * alternativer (valgt via søk) + valgfri begrunnelse. recipeId er den VISTE oppskriftens id; vi
 * validerer linjeposisjonen mot den viste oppskriften og lagrer på den deterministiske uuid-nøkkelen.
 * Samtidighetstrygt append (én rad). Returnerer et resultat klienten viser inline.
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
  // Valider linjeposisjonen mot den VISTE oppskriften (ikke en eldre DB-kopi).
  const lineCount = await lineCountForRecipe(recipeId);
  if (lineCount === null) return { ok: false, error: "Fant ikke oppskriften." };
  if (position >= lineCount) {
    return { ok: false, error: "Ingredienslinjen finnes ikke i oppskriften." };
  }

  const repo = getIngredientSubstitutionRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };

  const storageId = mapRecipeId(recipeId);
  try {
    const substitution = buildIngredientSubstitution(
      {
        recipeId: storageId,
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
    await repo.addForRecipe(storageId, substitution);
  } catch {
    return { ok: false, error: "Klarte ikke å lagre substitusjonen." };
  }

  revalidatePath("/admin/substitutions");
  return { ok: true };
}

/**
 * Godkjenn ETT agent-substitusjonsforslag (ADR 0124/0140): gjør det om til en persisterbar
 * `IngredientSubstitution` via `buildSubstitutionFromSuggestion` og lagrer det på SAMME nøkkel som
 * den manuelle stien. Admin fester kilden (manual_entry) ved godkjenning; `provenanceRunId` sporer
 * tilbake til agent-kjøringen. Posisjon + alternativer valideres mot den VISTE oppskriften, så et
 * forslag aldri kan lande på feil linje/oppskrift (samme vakter som `saveSubstitution`).
 */
export async function approveSuggestion(input: {
  recipeId: string;
  provenanceRunId: string;
  suggestion: SubstitutionSuggestion;
}): Promise<SubstitutionActionResult> {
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
  const lineCount = await lineCountForRecipe(recipeId);
  if (lineCount === null) return { ok: false, error: "Fant ikke oppskriften forslaget gjelder." };
  if (position >= lineCount) {
    return { ok: false, error: "Forslagets linjeposisjon finnes ikke i oppskriften." };
  }

  const repo = getIngredientSubstitutionRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };

  const storageId = mapRecipeId(recipeId);
  // Idempotent (Codex P2): et bundlet forslag er statisk og kan godkjennes på nytt etter en
  // reload/i en annen økt. Er det samme kjøring + linje allerede lagret, er det et no-op (ellers
  // ville duplikate alternativer hopet seg opp og blitt vist for brukerne).
  const existing = await loadSubstitutionsForRecipe(storageId);
  if (
    existing.some(
      (sub) =>
        sub.provenanceRunId === provenanceRunId && sub.recipeIngredientPosition === position,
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

  revalidatePath("/admin/substitutions");
  return { ok: true };
}

/** Fjern én substitusjon (atomisk enkeltrad-sletting – samtidighetstrygt, Codex P2). */
export async function deleteSubstitution(input: {
  recipeId: string;
  substitutionId: string;
}): Promise<SubstitutionActionResult> {
  await assertAdminAction();
  const repo = getIngredientSubstitutionRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };
  try {
    await repo.deleteForRecipe(mapRecipeId(input.recipeId.trim()), input.substitutionId);
  } catch {
    return { ok: false, error: "Klarte ikke å fjerne substitusjonen." };
  }
  revalidatePath("/admin/substitutions");
  return { ok: true };
}
