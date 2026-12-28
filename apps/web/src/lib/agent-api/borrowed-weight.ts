import "server-only";
import { isDeepStrictEqual } from "node:util";
import { revalidatePath } from "next/cache";
import type {
  BorrowableWeights,
  BorrowedWeightPort,
  BorrowedWeightProposal,
  WeightMeasure,
} from "@etisk-mat/agent-api";
import { MASS_ATTRIBUTES, massFieldsOf, massValueOf, type MassFields } from "@etisk-mat/domain";
import {
  acquireNutritionSnapshot,
  NewIngredientNutritionSnapshot,
  NUTRITION_SNAPSHOT_LOOKUP_PREFIX,
  nutritionSnapshotData,
  portionTexts,
  type SnapshotUse,
} from "@etisk-mat/matvaretabellen";
import { loadBorrowExpansionStrict } from "@/lib/supabase/ingredient-data-borrow";
import { getIngredientNutritionSnapshotRepository } from "@/lib/supabase/ingredient-nutrition-snapshots";
import { ingredientWithOwnWeights } from "./current-mass";
import { findIngredient } from "./gap-fill-price";

/**
 * Lånt vekt fra en lignende matvare i Matvaretabellen (ADR 0184 pkt. 15, #723). Lånet er en versjonert rad
 * av samme slag som næringsradene (ADR 0185), men brukt bare til vekten, så nettsiden og pipelinen regner
 * likt, og næring, klima og pris er urørt.
 */

const USE: Record<WeightMeasure, SnapshotUse> = {
  volume: "volume_weight",
  piece: "piece_weight",
  slice: "slice_weight",
};
const MEASURE_TEXT: Record<WeightMeasure, string> = {
  volume: "volum",
  piece: "helt stykk",
  slice: "skive",
};

type Prepared =
  | { ok: true; proposal: BorrowedWeightProposal; snapshot: NewIngredientNutritionSnapshot }
  | Extract<Awaited<ReturnType<BorrowedWeightPort["preview"]>>, { ok: false }>;

const UNAVAILABLE = {
  ok: false,
  code: "unavailable",
  message: "Databasen er ikke tilgjengelig. Prøv igjen senere.",
} as const;

/** Bare vektene raden gir som ingrediensen ikke har selv: egen vekt går alltid foran. */
export function missingWeights(current: MassFields, lent: MassFields): BorrowableWeights {
  return Object.assign(
    {},
    ...MASS_ATTRIBUTES.map((attribute) => {
      const value = massValueOf(lent, attribute);
      const missing = massValueOf(current, attribute) === undefined;
      return value !== undefined && missing ? massFieldsOf(attribute, value) : {};
    }),
  );
}

async function prepare(
  request: Parameters<BorrowedWeightPort["preview"]>[0],
  meta: { rationale: string; createdBy: string },
): Promise<Prepared> {
  const { measure, foodId } = request;
  const ingredient = await findIngredient(request.ingredient);
  if (!ingredient) return { ok: false, code: "not_found", message: "Fant ikke ingrediensen." };
  const usedFor = USE[measure];
  const [expansion, acquired] = await Promise.all([
    // Uten et tidligere lån av samme slag, så et bedre valg kan erstatte det.
    loadBorrowExpansionStrict({ ingredientId: ingredient.id, usedFor }),
    acquireNutritionSnapshot(foodId),
  ]);
  if (expansion === null) return UNAVAILABLE;
  if (!acquired.ok) {
    return acquired.code === "unavailable"
      ? { ok: false, code: "unavailable", message: acquired.message }
      : { ok: false, code: "invalid_lookup", message: acquired.message };
  }
  const snapshot = NewIngredientNutritionSnapshot.parse({
    ingredientId: ingredient.id,
    ingredientName: ingredient.canonicalName,
    sourceRecordId: "src-matvaretabellen",
    foodId,
    foodName: acquired.foodName,
    row: acquired.row,
    sourceCodes: acquired.sourceCodes,
    origin: "agent",
    lookupKey: `${NUTRITION_SNAPSHOT_LOOKUP_PREFIX}${foodId}`,
    nutritionMatch: "proxy",
    usedFor,
    ...meta,
  });
  const lent = nutritionSnapshotData({ ...snapshot, id: "forslag" });
  if (MASS_ATTRIBUTES.every((attribute) => massValueOf(lent, attribute) === undefined)) {
    return {
      ok: false,
      code: "invalid_lookup",
      message: `«${acquired.foodName}» har ingen vekt per ${MEASURE_TEXT[measure]} i Matvaretabellen. Velg en annen matvare; portions i nutrition_candidates viser målene.`,
    };
  }
  const current = expansion.applyBorrowedDensity(ingredientWithOwnWeights(ingredient));
  const weights = missingWeights(current, lent);
  const ownDensity = lent.massSources.some((source) => !source.standIn);
  if (ownDensity || Object.keys(weights).length === 0) {
    return {
      ok: false,
      code: "already_covered",
      message: `Ingrediensen har alt en egen vekt per ${MEASURE_TEXT[measure]}. Den går foran en lånt vekt.`,
    };
  }
  return {
    ok: true,
    snapshot,
    proposal: {
      ingredient: { id: ingredient.id, slug: ingredient.slug, name: ingredient.canonicalName },
      foodId,
      foodName: acquired.foodName,
      weights,
      basis: portionTexts(acquired.row.portions),
    },
  };
}

export function createWebBorrowedWeightPort(): BorrowedWeightPort {
  return {
    async preview(request) {
      const prepared = await prepare(request, { rationale: "Forslag.", createdBy: "forslag" });
      return prepared.ok ? { ok: true, proposal: prepared.proposal } : prepared;
    },

    async store({ expected, rationale, createdBy, ...request }) {
      const repo = getIngredientNutritionSnapshotRepository();
      if (!repo) return UNAVAILABLE;
      const prepared = await prepare(request, { rationale, createdBy });
      if (!prepared.ok) return prepared;
      if (!isDeepStrictEqual(prepared.proposal.weights, expected)) {
        return {
          ok: false,
          code: "stale_proposal",
          message: "Vekten matvaren gir, er endret siden forslaget ble laget. Foreslå på nytt.",
        };
      }
      await repo.insert(prepared.snapshot);
      revalidatePath(`/ingredienser/${prepared.proposal.ingredient.slug}`);
      revalidatePath("/oppskrifter", "layout");
      return { ok: true };
    },
  };
}
