import { z } from "zod";

/**
 * Områdene der en ingrediens kan mangle data (samme vokabular som detektorenes `missing_*`). Systemet
 * finner hullene selv, og agentkøen fyller dem med uavhengig kontroll (ADR 0177). Admin melder ikke inn
 * hull og sender ikke hint; faglige føringer ligger som regler i avklaringskøen (ADR 0182).
 */
export const IngredientGapDimension = z.enum(["environment", "welfare", "price", "nutrition"]);
export type IngredientGapDimension = z.infer<typeof IngredientGapDimension>;

/** Nøkkelen for ett (ingrediens, område)-hull. */
export function gapDimensionKey(ingredientId: string, dimension: string): string {
  return `${ingredientId}::${dimension}`;
}
