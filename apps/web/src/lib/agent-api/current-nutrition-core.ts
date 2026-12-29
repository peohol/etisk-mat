import type { EvidenceItem, NutritionMatch } from "@etisk-mat/domain";
import type { IngredientCurrentNutrition, NutritionValue } from "@etisk-mat/agent-api";
import {
  MATVARETABELLEN_TITLE,
  USDA_SOURCE_RECORD_ID,
  USDA_TITLE,
} from "@etisk-mat/matvaretabellen";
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
  snapshot: {
    foodId: string;
    foodName: string;
    nutritionMatch: NutritionMatch;
    sourceRecordId?: string;
  } | null;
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

/** Den laveste sikkerheten blant næringstallene, så en stedfortreder aldri ser sikrere ut enn den er. */
function lowestConfidence(evidence: readonly EvidenceItem[]): number {
  return Math.min(
    ...evidence.filter((item) => item.dimension === "health").map((item) => item.confidence),
  );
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
      match: null,
      confidence: lowestConfidence(sources.corpusEvidence),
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
      match: sources.borrow?.nutritionMatch ?? "proxy",
      confidence: lowestConfidence(sources.borrowedEvidence),
      values: borrowed,
    };
  }
  const fromUsda = sources.snapshot?.sourceRecordId === USDA_SOURCE_RECORD_ID;
  return {
    origin: fromUsda ? "usda_rad" : "matvaretabellen_rad",
    source: sources.snapshot
      ? `${fromUsda ? USDA_TITLE : MATVARETABELLEN_TITLE}: «${sources.snapshot.foodName}» (matvarekode ${sources.snapshot.foodId})`
      : `Matvaretabellen (rad i databasen for ${ingredientId})`,
    foodId: sources.snapshot?.foodId ?? null,
    lenderId: null,
    match: sources.snapshot?.nutritionMatch ?? null,
    confidence: lowestConfidence(sources.borrowedEvidence),
    values: borrowed,
  };
}
