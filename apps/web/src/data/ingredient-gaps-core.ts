import type { IngredientGapDimension } from "@etisk-mat/domain";

/*
 * Ren, testbar kjerne for hull-deteksjonen (Fase 5). Ingen server-/data-avhengigheter, så den kan
 * enhetstestes; server-aggregatoren (`ingredient-gaps.ts`) mater den med dekningssignaler beregnet fra
 * de samme kildene som ingredienssiden.
 */

/** Dekningssignaler per ingrediens (samme betingelser som ingredienssidens kort). */
export interface IngredientDimensionCoverage {
  hasNutrition: boolean;
  hasEnvironment: boolean;
  /** Er dyrevelferd relevant (animalsk)? Kun da kan den mangle. */
  welfareApplicable: boolean;
  hasWelfare: boolean;
  hasPrice: boolean;
}

/** Hvilke dimensjoner mangler, gitt dekningssignalene. Fast, forutsigbar rekkefølge. */
export function missingGapDimensions(
  coverage: IngredientDimensionCoverage,
): IngredientGapDimension[] {
  const missing: IngredientGapDimension[] = [];
  if (!coverage.hasNutrition) missing.push("nutrition");
  if (!coverage.hasEnvironment) missing.push("environment");
  if (coverage.welfareApplicable && !coverage.hasWelfare) missing.push("welfare");
  if (!coverage.hasPrice) missing.push("price");
  return missing;
}
