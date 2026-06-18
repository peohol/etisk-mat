"use server";

import { writeFileSync } from "node:fs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { findPipelineDir } from "@/data/pipeline-admin";
import {
  completionTemplatePath,
  loadCompletionReview,
  type CompletionTemplateFile,
} from "@/data/ingredient-completions";

/**
 * Server-action for review-siden (ADR 0099 §8): skriver admins beslutning inn i fil-køens
 * beslutnings-mal (`ingredient-completions/<id>.json`). Lokal admin-flyt (auth utenfor v1); ingen
 * Supabase. Realiseringen (KI-standardisering + frigiving) skjer i CLI-ens `--apply`.
 *
 * Vercels runtime-filsystem er read-only – da feiler skrivingen trygt med status «nostore» (verktøyet
 * er ment kjørt lokalt der køen er skrivbar).
 */

const PAGE_BASE = "/admin/ingredienser";

function finish(ingredientId: string, status: string): never {
  revalidatePath(`${PAGE_BASE}/${ingredientId}`);
  redirect(`${PAGE_BASE}/${ingredientId}?status=${status}`);
}

export async function saveCompletionDecision(formData: FormData): Promise<void> {
  const ingredientId = String(formData.get("ingredientId") ?? "").trim();
  if (!ingredientId) redirect(PAGE_BASE);

  const baseDir = findPipelineDir();
  const template = baseDir ? loadCompletionReview(ingredientId, baseDir) : undefined;
  if (!baseDir || !template) finish(ingredientId, "notemplate");

  const str = (key: string): string | null => {
    const value = String(formData.get(key) ?? "").trim();
    return value.length > 0 ? value : null;
  };

  // Ernærings-radioen: en matvarekode, «annet» (fritekst per felt), eller ingen.
  const nutritionChoice = str("nutritionChoice");
  const nutritionChoiceFoodId =
    nutritionChoice && nutritionChoice !== "annet" && nutritionChoice !== "" ? nutritionChoice : null;

  const fieldEntries = template.task.fields
    .filter((field) => field.status === "mangler")
    .map((field) => {
      const decisionRaw = str(`decision_${field.key}`);
      const decision: "fritekst" | "ikke_mulig" | null =
        decisionRaw === "fritekst" ? "fritekst" : decisionRaw === "ikke_mulig" ? "ikke_mulig" : null;
      return {
        key: field.key,
        dimension: field.dimension,
        label: field.label,
        status: field.status,
        decision,
        freeText: decision === "fritekst" ? str(`freeText_${field.key}`) : null,
        rationale: str(`rationale_${field.key}`),
      };
    });

  const unitEntries = template.task.unknownUnits.map((unknown, index) => {
    const canonicalRaw = str(`unit_${index}_canonical`);
    const amountRaw = str(`unit_${index}_amount`);
    const canonicalUnit: "g" | "ml" | null =
      canonicalRaw === "g" ? "g" : canonicalRaw === "ml" ? "ml" : null;
    return {
      unit: unknown.unit,
      canonicalUnit,
      amount: amountRaw !== null ? Number(amountRaw) : null,
      rationale: str(`unit_${index}_rationale`),
    };
  });

  const updated: CompletionTemplateFile = {
    ...template,
    nutritionChoiceFoodId,
    nutritionChoiceRationale: str("nutritionChoiceRationale"),
    fieldEntries,
    unitEntries,
  };

  try {
    writeFileSync(completionTemplatePath(ingredientId, baseDir), `${JSON.stringify(updated, null, 2)}\n`, "utf8");
  } catch {
    finish(ingredientId, "nostore");
  }
  finish(ingredientId, "saved");
}
