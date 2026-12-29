import "server-only";
import type { IngredientDataBorrow, NutritionMatch } from "@etisk-mat/domain";
import {
  acquireNutritionSnapshot,
  acquireUsdaSnapshot,
  INGREDIENT_DATA_BORROWS,
  NUTRITION_LENDERS,
  nutritionTableLookup,
  USDA_TABLE,
  type NutritionTable,
} from "@etisk-mat/matvaretabellen";
import type { GapFillOutcome, GapFillRejection } from "@etisk-mat/agent-api";
import { isKnownBorrower, storeDataBorrow } from "@/lib/data-borrow-store";
import { getIngredientDataBorrowRepository } from "@/lib/supabase/ingredient-data-borrow";
import { loadDeletedIngredientKeys } from "@/lib/supabase/ingredient-admin-state";
import {
  getIngredientNutritionSnapshotRepository,
  loadCurrentNutritionSnapshotsStrict,
} from "@/lib/supabase/ingredient-nutrition-snapshots";
import {
  isSameAgentNutritionFill,
  NUTRITION_BORROWS_UNVERIFIED_REASON,
  nutritionBorrowBlockedReason,
  nutritionFillBlockedReason,
  nutritionSnapshotFillBlock,
} from "./nutrition-fill";

/**
 * Web-appens del av «fyll hull» for næring (ADR 0177): lagrer et næringslån via nøyaktig samme vei og vakter
 * som admin-datalånet på ingredienssiden (`storeDataBorrow`). Tallene kopieres av koden fra utlånerens
 * Matvaretabellen-bevis i det versjonerte snapshotet i repoet; agenten velger bare utlåneren.
 * Finnes ingen egnet utlåner, kan agenten i stedet gi en matvarekode («mvt:<kode>»): koden henter da
 * matvaren live fra Matvaretabellen og lagrer den som en ny, uforanderlig rad i databasen (ADR 0185).
 * Mangler Matvaretabellen matvaren, gir agenten en FDC-id («fdc:<id>»), og raden bygges av USDA-tabellen i
 * repoet (#941).
 */

const MATCH_SUMMARY: Record<NutritionMatch, string> = {
  same_food: "Samme matvare.",
  proxy: "Stedfortreder, lagret med lavere sikkerhet.",
};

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
  /** Utlåner-id (datalån), «mvt:<matvarekode>» (Matvaretabellen) eller «fdc:<id>» (USDA). */
  lenderId: string;
  match: NutritionMatch;
  rationale: string;
  filledBy: string;
}): Promise<GapFillOutcome> {
  const [blocked, deleted, snapshots] = await Promise.all([
    loadNutritionFillBlocker(),
    loadDeletedIngredientKeys(),
    loadCurrentNutritionSnapshotsStrict(),
  ]);
  const snapshotBlock = nutritionSnapshotFillBlock(input.ingredientId, snapshots);
  if (snapshotBlock) return { ok: false, ...snapshotBlock };
  const reason = blocked(input.ingredientId);
  if (reason === NUTRITION_BORROWS_UNVERIFIED_REASON) {
    return { ok: false, code: "unavailable", message: reason };
  }
  if (reason) return { ok: false, code: "ineligible", message: reason };
  const lookup = nutritionTableLookup(input.lenderId);
  if (lookup !== null) return fillFromTable({ ...input, ...lookup });
  if (input.lenderId.includes(":")) {
    return { ok: false, code: "invalid_lookup", message: "Ugyldig matvarekode." };
  }
  const borrowReason = nutritionBorrowBlockedReason(
    input.ingredientId,
    await loadExistingBorrowsStrict(),
  );
  if (borrowReason) {
    return {
      ok: false,
      code: borrowReason === NUTRITION_BORROWS_UNVERIFIED_REASON ? "unavailable" : "ineligible",
      message: borrowReason,
    };
  }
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
    nutritionMatch: input.match,
    rationale: input.rationale,
  });
  if (!result.ok) return { ok: false, code: result.code, message: result.error };
  const lender = NUTRITION_LENDERS.find((candidate) => candidate.id === input.lenderId);
  return {
    ok: true,
    stored: 1,
    summary: `Næringsinnhold for «${input.name}» lånt fra «${lender?.name ?? input.lenderId}» (Matvaretabellen). ${MATCH_SUMMARY[input.match]}`,
  };
}

/** Henter matvaren fra tabellen og lagrer den som en ny versjonert rad for ingrediensen (ADR 0185). */
async function fillFromTable(input: {
  ingredientId: string;
  name: string;
  table: NutritionTable;
  foodId: string;
  match: NutritionMatch;
  rationale: string;
  filledBy: string;
}): Promise<GapFillOutcome> {
  const repo = getIngredientNutritionSnapshotRepository();
  if (!repo) return { ok: false, code: "unavailable", message: "Databasen er ikke tilgjengelig." };
  const { table, foodId } = input;
  const acquired =
    table === USDA_TABLE
      ? await acquireUsdaSnapshot(foodId)
      : await acquireNutritionSnapshot(foodId);
  if (!acquired.ok) {
    return {
      ok: false,
      code: acquired.code === "unavailable" ? "unavailable" : "invalid_lookup",
      message: acquired.message,
    };
  }
  try {
    await repo.insert({
      ingredientId: input.ingredientId,
      ingredientName: input.name,
      sourceRecordId: table.sourceRecordId,
      foodId,
      foodName: acquired.foodName,
      row: acquired.row,
      sourceCodes: acquired.sourceCodes,
      origin: "agent",
      lookupKey: `${table.lookupPrefix}${foodId}`,
      nutritionMatch: input.match,
      rationale: input.rationale,
      createdBy: input.filledBy,
    });
  } catch {
    return { ok: false, code: "error", message: "Klarte ikke å lagre. Prøv igjen." };
  }
  return {
    ok: true,
    stored: 1,
    summary: `Næringsinnhold for «${input.name}» hentet fra ${table.title} («${acquired.foodName}», matvarekode ${foodId}). ${MATCH_SUMMARY[input.match]}`,
  };
}

const CHANGED_SINCE_FILL = {
  ok: false as const,
  code: "changed_since_fill" as const,
  message:
    "Det som er lagret nå, er ikke agentens fylling (endret eller lagt inn av andre). Ingenting er fjernet; gi fra deg oppgaven med blocked.",
};

export async function revertNutritionFill(input: {
  ingredientId: string;
  lenderId: string;
  rationale: string;
}): Promise<{ ok: true } | Rejection> {
  const lookup = nutritionTableLookup(input.lenderId);
  if (lookup !== null) {
    const repo = getIngredientNutritionSnapshotRepository();
    const current = await loadCurrentNutritionSnapshotsStrict();
    if (!repo || current === null) {
      return { ok: false, code: "unavailable", message: "Databasen er ikke tilgjengelig." };
    }
    const stored = current.find((snapshot) => snapshot.ingredientId === input.ingredientId);
    if (!stored) return { ok: true };
    if (
      stored.foodId !== lookup.foodId ||
      stored.sourceRecordId !== lookup.table.sourceRecordId ||
      stored.origin !== "agent" ||
      stored.rationale.trim() !== input.rationale.trim()
    ) {
      return CHANGED_SINCE_FILL;
    }
    await repo.retract(stored.id, "Underkjent av uavhengig kontroll.");
    return { ok: true };
  }
  const repo = getIngredientDataBorrowRepository();
  if (!repo) return { ok: false, code: "unavailable", message: "Databasen er ikke tilgjengelig." };
  const stored = (await repo.list()).find((borrow) => borrow.ingredientId === input.ingredientId);
  if (!isSameAgentNutritionFill(stored, input.lenderId, input.rationale)) return CHANGED_SINCE_FILL;
  await repo.delete(input.ingredientId);
  return { ok: true };
}
