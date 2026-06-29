"use server";

import { revalidatePath } from "next/cache";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getIngredientDataBorrowRepository } from "@/lib/supabase/ingredient-data-borrow";
import { loadPublishedPipelineData } from "@/data/published-recipes";

// Utlånerne MÅ være ekte korpus-ingredienser (Matvaretabellen) – de har kildebelagt næring/tetthet og
// en ingrediensside «lånt fra X»-lenken kan peke på (sporbarhet, ADR 0130). Repositoryet håndhever
// dette autoritativt; vi sjekker også her for en vennlig feilmelding.
const LENDER_CORPUS_IDS: ReadonlySet<string> = new Set(
  matvaretabellenImport.ingredients.map((ingredient) => ingredient.id),
);

// Låntakeren kan være en hvilken som helst ingrediens i korpuset ELLER et pipeline-utkast (f.eks.
// `ing-limesaft`). Vi krever at id-en finnes her, så navnet alltid kan slås opp (ingen rå id lagret).
const BORROWER_CORPUS_IDS: ReadonlySet<string> = new Set<string>([
  ...matvaretabellenImport.ingredients.map((ingredient) => ingredient.id),
  ...loadPublishedPipelineData().ingredientDrafts.map((ingredient) => ingredient.id),
]);

export type DataBorrowActionResult = { ok: true } | { ok: false; error: string };

/**
 * Lagre (upsert) ÉT datalån (ADR 0130/0131): låntakeren (ingrediensen som mangler data) låner næring
 * og/eller tetthet fra ÉN utlåner-ingrediens. Ett lån per låntaker – lagring overskriver et tidligere
 * lån for samme låntaker. Returnerer et resultat klienten viser inline.
 */
export async function saveDataBorrow(input: {
  ingredientId: string;
  lenderId: string;
  borrowNutrition: boolean;
  borrowDensity: boolean;
  rationale: string;
}): Promise<DataBorrowActionResult> {
  await assertAdminAction();

  const ingredientId = input.ingredientId.trim();
  const lenderId = input.lenderId.trim();
  const rationale = input.rationale.trim();

  if (ingredientId.length === 0) {
    return { ok: false, error: "Velg ingrediensen som mangler data." };
  }
  if (!BORROWER_CORPUS_IDS.has(ingredientId)) {
    return { ok: false, error: "Fant ikke ingrediensen i registeret." };
  }
  if (lenderId.length === 0) {
    return { ok: false, error: "Velg ingrediensen det skal lånes fra." };
  }
  if (!LENDER_CORPUS_IDS.has(lenderId)) {
    return {
      ok: false,
      error: "Ingrediensen det lånes fra må være en ingrediens fra Matvaretabellen (med egne data).",
    };
  }
  if (ingredientId === lenderId) {
    return { ok: false, error: "En ingrediens kan ikke låne fra seg selv." };
  }
  if (!input.borrowNutrition && !input.borrowDensity) {
    return { ok: false, error: "Velg om det skal lånes næring, tetthet eller begge." };
  }
  if (rationale.length === 0) {
    return { ok: false, error: "Skriv en kort begrunnelse for at de to ingrediensene er like nok." };
  }

  const repo = getIngredientDataBorrowRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };

  const borrow = {
    ingredientId,
    ...(input.borrowNutrition ? { nutritionFromId: lenderId } : {}),
    ...(input.borrowDensity ? { densityFromId: lenderId } : {}),
    rationale,
  };

  try {
    await repo.upsert(borrow, LENDER_CORPUS_IDS);
  } catch {
    return { ok: false, error: "Klarte ikke å lagre datalånet." };
  }

  revalidatePath("/admin/data-borrow");
  return { ok: true };
}

/** Fjern ÉT datalån (atomisk enkeltrad-sletting). */
export async function deleteDataBorrow(input: {
  ingredientId: string;
}): Promise<DataBorrowActionResult> {
  await assertAdminAction();
  const repo = getIngredientDataBorrowRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };
  try {
    await repo.delete(input.ingredientId.trim());
  } catch {
    return { ok: false, error: "Klarte ikke å fjerne datalånet." };
  }
  revalidatePath("/admin/data-borrow");
  return { ok: true };
}
