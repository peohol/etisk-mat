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

/**
 * Ingrediensene der et område er avklart «ikke aktuelt», fra et sett av {@link gapDimensionKey}-nøkler
 * (`closedGaps`, ADR 0178). De bidrar 0 og teller som dekket i energi, klima og pris (#884).
 */
export function closedGapIngredientIds(
  closedGaps: ReadonlySet<string>,
  dimension: IngredientGapDimension,
): Set<string> {
  const suffix = gapDimensionKey("", dimension);
  return new Set(
    [...closedGaps]
      .filter((key) => key.endsWith(suffix))
      .map((key) => key.slice(0, -suffix.length)),
  );
}
