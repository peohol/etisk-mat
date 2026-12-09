import "server-only";
import type { IngredientDataBorrow } from "@etisk-mat/domain";
import { INGREDIENT_DATA_BORROWS, NUTRITION_LENDERS } from "@etisk-mat/matvaretabellen";
import type { GapFillOutcome, GapFillRejection } from "@etisk-mat/agent-api";
import { isKnownBorrower, storeDataBorrow } from "@/lib/data-borrow-store";
import { getIngredientDataBorrowRepository } from "@/lib/supabase/ingredient-data-borrow";
import { loadDeletedIngredientKeys } from "@/lib/supabase/ingredient-admin-state";
import {
  isSameAgentNutritionFill,
  NUTRITION_BORROWS_UNVERIFIED_REASON,
  nutritionFillBlockedReason,
} from "./nutrition-fill";

/**
 * Web-appens del av «fyll hull» for næring (ADR 0177): lagrer et næringslån via nøyaktig samme vei og vakter
 * som admin-datalånet på ingredienssiden (`storeDataBorrow`). Tallene kopieres av koden fra utlånerens
 * Matvaretabellen-bevis i det versjonerte snapshotet i repoet; agenten velger bare utlåneren.
 */

type Rejection = { ok: false; code: GapFillRejection; message: string };

/**
 * Alle lån (DB ∪ seed), lest strengt: `null` når databasen ikke kan leses. Den vanlige lesehjelperen
 * svelger feil og gir tom liste, som her ville sett ut som «ingen lån» og latt agenten overskrive et
 * redaktørlån. Derfor fail closed.
 */
async function loadExistingBorrowsStrict(): Promise<IngredientDataBorrow[] | null> {
  const repo = getIngredientDataBorrowRepository();
  if (!repo) return null;
  try {
    return [...INGREDIENT_DATA_BORROWS, ...(await repo.list())];
  } catch {
    return null;
  }
}

/** Lager en blokkeringsregel for hull: alle lån (DB ∪ seed) lastes én gang per forespørsel. */
export async function loadNutritionFillBlocker(): Promise<(ingredientId: string) => string | null> {
  const existing = await loadExistingBorrowsStrict();
  return (ingredientId) =>
    nutritionFillBlockedReason(ingredientId, isKnownBorrower(ingredientId), existing);
}

export async function fillNutritionGap(input: {
  ingredientId: string;
  name: string;
  lenderId: string;
  rationale: string;
}): Promise<GapFillOutcome> {
  const [blocked, deleted] = await Promise.all([
    loadNutritionFillBlocker(),
    loadDeletedIngredientKeys(),
  ]);
  const reason = blocked(input.ingredientId);
  if (reason === NUTRITION_BORROWS_UNVERIFIED_REASON) {
    return { ok: false, code: "unavailable", message: reason };
  }
  if (reason) return { ok: false, code: "ineligible", message: reason };
  if (deleted.has(input.lenderId)) {
    return {
      ok: false,
      code: "invalid_lookup",
      message: "Ingrediensen du vil låne fra er slettet. Velg en annen.",
    };
  }
  const result = await storeDataBorrow({
    ingredientId: input.ingredientId,
    lenderId: input.lenderId,
    borrowNutrition: true,
    borrowDensity: false,
    rationale: input.rationale,
  });
  if (!result.ok) return { ok: false, code: result.code, message: result.error };
  const lender = NUTRITION_LENDERS.find((candidate) => candidate.id === input.lenderId);
  return {
    ok: true,
    stored: 1,
    summary: `Næringsinnhold for «${input.name}» lånt fra «${lender?.name ?? input.lenderId}» (Matvaretabellen).`,
  };
}

export async function revertNutritionFill(input: {
  ingredientId: string;
  lenderId: string;
  rationale: string;
}): Promise<{ ok: true } | Rejection> {
  const repo = getIngredientDataBorrowRepository();
  if (!repo) return { ok: false, code: "unavailable", message: "Databasen er ikke tilgjengelig." };
  const stored = (await repo.list()).find((borrow) => borrow.ingredientId === input.ingredientId);
  if (!isSameAgentNutritionFill(stored, input.lenderId, input.rationale)) {
    return {
      ok: false,
      code: "changed_since_fill",
      message:
        "Det som er lagret nå, er ikke agentens fylling (endret eller lagt inn av andre). Ingenting er fjernet; gi fra deg oppgaven med blocked.",
    };
  }
  await repo.delete(input.ingredientId);
  return { ok: true };
}
