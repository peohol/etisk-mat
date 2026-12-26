/**
 * De vedtatte valgene for dyrevelferd når data mangler eller varen er sammensatt (#756), samlet så et annet
 * svar bare endrer tallene her. Endres et valg, bumpes `welfare-recipe` (og `welfare-composite`).
 */
export interface WelfarePolicy {
  /**
   * Regn uten ingrediensene som mangler data når skåren i verste fall faller mindre enn dette, som andel av
   * skåren uten dem. Ellers lånes en skår.
   */
  maxWorstCaseDrop: number;
  /** Skårene som alle må falle mindre enn grensen. */
  decidingScores: readonly ("welfare" | "ethics")[];
  /** Om bare den animalske delen av en sammensatt vare teller, eller hele varen. */
  compositeCounts: "animal_part" | "whole_product";
}

export const WELFARE_POLICY: WelfarePolicy = {
  maxWorstCaseDrop: 0.05,
  decidingScores: ["welfare", "ethics"],
  compositeCounts: "animal_part",
};

/** Potensmiddel-parameter r = 0,5: qᵢ = (vᵢ/100)^r, og V = 100·(Σcᵢqᵢ/Σcᵢ)^(1/r). */
export const WELFARE_RECIPE_POWER_MEAN_R = 0.5;

/** Kalorier med samme velferdsskår. Planter har 100. */
export interface WelfareCalories {
  calories: number;
  welfare: number;
}

/** V = 100·(Σcᵢ·√(vᵢ/100) / Σcᵢ)², eller undefined uten kalorier å veie med. */
export function calorieWeightedWelfare(parts: readonly WelfareCalories[]): number | undefined {
  let total = 0;
  let weighted = 0;
  for (const { calories, welfare } of parts) {
    total += calories;
    weighted += calories * welfareQuality(welfare);
  }
  if (total <= 0) return undefined;
  return Math.min(100, 100 * Math.pow(weighted / total, 1 / WELFARE_RECIPE_POWER_MEAN_R));
}

/** qᵢ = (vᵢ/100)^r, der r = 0,5 er kvadratroten. */
export function welfareQuality(welfare: number): number {
  return Math.sqrt(Math.min(100, Math.max(0, welfare)) / 100);
}
