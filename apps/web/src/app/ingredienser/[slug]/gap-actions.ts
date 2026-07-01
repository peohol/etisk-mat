"use server";

import { revalidatePath } from "next/cache";
import { IngredientGapDimension } from "@etisk-mat/domain";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getIngredientGapHintRepository } from "@/lib/supabase/ingredient-gap-hint";

export type GapHintResult = { ok: true } | { ok: false; error: string };

function revalidate(slug: string | undefined): void {
  if (slug) revalidatePath(`/ingredienser/${slug}`);
  revalidatePath("/admin/gaps");
}

/**
 * Send en «fyll hull»-hint til agent-innboksen (Fase 5). ADMIN-only. Knytter en kommentar og/eller
 * kilde-lenke til ÉT hull (ingrediens + dimensjon). Aktøren (e-post) settes ALLTID fra økten, aldri
 * fra klienten. Idempotent (upsert på ingrediens+dimensjon). Repository-laget håndhever at minst én av
 * kommentar/kilde er satt, og at kilden er en http(s)-URL.
 */
export async function submitGapHint(input: {
  ingredientId: string;
  dimension: string;
  comment?: string;
  sourceUrl?: string;
  slug?: string;
}): Promise<GapHintResult> {
  await assertAdminAction();

  const ingredientId = input.ingredientId.trim();
  if (ingredientId.length === 0) return { ok: false, error: "Mangler ingrediens." };
  const dimension = IngredientGapDimension.safeParse(input.dimension);
  if (!dimension.success) return { ok: false, error: "Ukjent dimensjon." };

  const comment = input.comment?.trim();
  const sourceUrl = input.sourceUrl?.trim();
  if (!comment && !sourceUrl) {
    return { ok: false, error: "Skriv en kommentar eller lim inn en kilde-lenke." };
  }

  const repo = getIngredientGapHintRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig akkurat nå." };

  const user = await getAuthenticatedUser();
  try {
    await repo.upsert({
      ingredientId,
      dimension: dimension.data,
      status: "submitted",
      ...(comment ? { comment } : {}),
      ...(sourceUrl ? { sourceUrl } : {}),
      ...(user?.email ? { submittedBy: user.email } : {}),
    });
  } catch {
    return { ok: false, error: "Klarte ikke å sende. Sjekk at kilde-lenken er en http(s)-adresse." };
  }
  revalidate(input.slug);
  return { ok: true };
}

/** Trekk tilbake en hint (sletter den). ADMIN-only. */
export async function withdrawGapHint(input: {
  ingredientId: string;
  dimension: string;
  slug?: string;
}): Promise<GapHintResult> {
  await assertAdminAction();
  const dimension = IngredientGapDimension.safeParse(input.dimension);
  if (!dimension.success) return { ok: false, error: "Ukjent dimensjon." };

  const repo = getIngredientGapHintRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig akkurat nå." };
  try {
    await repo.delete(input.ingredientId.trim(), dimension.data);
  } catch {
    return { ok: false, error: "Klarte ikke å trekke tilbake. Prøv igjen." };
  }
  revalidate(input.slug);
  return { ok: true };
}

/**
 * Skjul et hull som ikke relevant (`dismissed`), så det faller av admin-oversikten. ADMIN-only.
 * Ingen kommentar/kilde kreves. Kan gjenåpnes ved å trekke tilbake (slette) hinten.
 */
export async function dismissGap(input: {
  ingredientId: string;
  dimension: string;
  slug?: string;
}): Promise<GapHintResult> {
  await assertAdminAction();
  const dimension = IngredientGapDimension.safeParse(input.dimension);
  if (!dimension.success) return { ok: false, error: "Ukjent dimensjon." };

  const repo = getIngredientGapHintRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig akkurat nå." };

  const user = await getAuthenticatedUser();
  try {
    await repo.upsert({
      ingredientId: input.ingredientId.trim(),
      dimension: dimension.data,
      status: "dismissed",
      ...(user?.email ? { submittedBy: user.email } : {}),
    });
  } catch {
    return { ok: false, error: "Klarte ikke å skjule. Prøv igjen." };
  }
  revalidate(input.slug);
  return { ok: true };
}
