import type { EvidenceItem } from "@etisk-mat/domain";
import type { IngredientCurrentNutrition, NutritionValue } from "@etisk-mat/agent-api";
import type { IngredientDataBorrowInfo } from "@/data/ingredient-data-borrow";

/** Hva en ingrediens' næring kan bygge på, slik ingredienssiden og skåren ser det. */
export interface NutritionSources {
  /** Korpusets egne Matvaretabellen-tall for ingrediensen. */
  corpusEvidence: readonly EvidenceItem[];
  /** Tall fra et datalån eller en versjonert rad i databasen (samme utvidelse som skåringen). */
  borrowedEvidence: readonly EvidenceItem[];
  /** Lånet bak `borrowedEvidence`, eller null når tallene kommer fra en rad. */
  borrow: IngredientDataBorrowInfo | null;
  /** Gjeldende versjonerte rad for ingrediensen, eller null. */
  snapshot: { foodId: string; foodName: string } | null;
}

function toValues(evidence: readonly EvidenceItem[]): NutritionValue[] {
  return evidence
    .filter((item) => item.dimension === "health" && typeof item.value === "number")
    .map((item) => ({
      claim: item.claim,
      value: item.value as number,
      unit: item.valueUnit ?? "",
      basis: item.valueBasis ?? "",
    }));
}

/**
 * Beskriver tallene skåringen bruker for ingrediensen og hvor de kommer fra. Samme rekkefølge som
 * skåringen: korpusets egne tall, ellers lån (et redaktørvalg går foran raden), ellers raden. Ren.
 */
export function describeCurrentNutrition(
  ingredientId: string,
  sources: NutritionSources,
): IngredientCurrentNutrition | null {
  const own = toValues(sources.corpusEvidence);
  if (own.length > 0) {
    return {
      origin: "korpus",
      source: "Matvaretabellen (i repoet)",
      foodId: null,
      lenderId: null,
      values: own,
    };
  }
  const borrowed = toValues(sources.borrowedEvidence);
  if (borrowed.length === 0) return null;
  const lender = sources.borrow?.nutritionFrom;
  if (lender) {
    return {
      origin: "lån",
      source: `Lånt fra «${lender.name}» (Matvaretabellen)`,
      foodId: null,
      lenderId: lender.id,
      values: borrowed,
    };
  }
  return {
    origin: "matvaretabellen_rad",
    source: sources.snapshot
      ? `Matvaretabellen: «${sources.snapshot.foodName}» (matvarekode ${sources.snapshot.foodId})`
      : `Matvaretabellen (rad i databasen for ${ingredientId})`,
    foodId: sources.snapshot?.foodId ?? null,
    lenderId: null,
    values: borrowed,
  };
}
