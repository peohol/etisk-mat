"use server";

import { revalidatePath } from "next/cache";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getIngredientAdminEvidenceRepository } from "@/lib/supabase/ingredient-admin-evidence";
import {
  getIngredientGapHintRepository,
  loadGapHintsForIngredient,
} from "@/lib/supabase/ingredient-gap-hint";
import { isAgentEnvironmentFill } from "@/lib/agent-api/agent-fill";
import { cancelPendingFillReview } from "@/lib/agent-api/cancel-fill-review";

export type AgentFillActionResult = { ok: true } | { ok: false; error: string };

/**
 * Redaktøren fjerner klimatall systemet la inn automatisk (ADR 0177, adminavvikling trinn A). ADMIN-only.
 * Fjerner BARE når alt som er lagret er agentens fylling, så data et menneske har lagt inn aldri slettes
 * herfra. En ev. kommentar lagres på hullet, så neste automatiske forsøk tar hensyn til den (og den
 * uavhengige kontrollen ser den).
 */
export async function removeAgentEnvironmentFill(input: {
  ingredientId: string;
  slug: string;
  comment?: string;
}): Promise<AgentFillActionResult> {
  await assertAdminAction();
  const ingredientId = input.ingredientId.trim();
  if (ingredientId.length === 0) return { ok: false, error: "Mangler ingrediens." };

  const evidenceRepo = getIngredientAdminEvidenceRepository();
  if (!evidenceRepo) return { ok: false, error: "Databasen er ikke tilgjengelig akkurat nå." };

  try {
    const stored = (await evidenceRepo.list()).filter(
      (item) => item.subjectId === ingredientId && item.dimension === "environment",
    );
    if (!isAgentEnvironmentFill(stored)) {
      return {
        ok: false,
        error: "Klimatallene her er ikke lagt inn automatisk, så de kan ikke fjernes herfra.",
      };
    }
    await evidenceRepo.deleteFor(ingredientId, "environment");
  } catch {
    return { ok: false, error: "Klarte ikke å fjerne tallene. Prøv igjen." };
  }

  // En ventende kontroll gjelder nå tall som ikke finnes; avbryt den, så en ny fylling får sin egen.
  if (!(await cancelPendingFillReview(ingredientId, "environment", "Fylling fjernet av redaktør."))) {
    revalidatePath(`/ingredienser/${input.slug}`);
    return {
      ok: false,
      error:
        "Tallene er fjernet, men systemet fikk ikke ryddet opp i kontrollen. Prøv å trykke på nytt om litt.",
    };
  }

  const comment = input.comment?.trim();
  if (comment) {
    const user = await getAuthenticatedUser();
    try {
      // Behold en ev. kildelenke som alt ligger på hullet (upsert ville ellers satt den til NULL).
      const existing = (await loadGapHintsForIngredient(ingredientId)).get("environment");
      await getIngredientGapHintRepository()?.upsert({
        ingredientId,
        dimension: "environment",
        status: "submitted",
        comment,
        ...(existing?.sourceUrl ? { sourceUrl: existing.sourceUrl } : {}),
        ...(user?.email ? { submittedBy: user.email } : {}),
      });
    } catch {
      // Tallene er fjernet; kommentaren kan skrives på nytt i kortet.
      revalidatePath(`/ingredienser/${input.slug}`);
      return {
        ok: false,
        error: "Tallene er fjernet, men kommentaren ble ikke lagret. Skriv den på nytt i kortet.",
      };
    }
  }

  revalidatePath(`/ingredienser/${input.slug}`);
  revalidatePath("/admin/gaps");
  return { ok: true };
}
