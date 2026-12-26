import type { IngredientCategory, IngredientPriceSnapshot } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { expandPriceSnapshots, type PriceExpansion } from "@etisk-mat/public-data";
import { loadPipelineReference } from "@/data/pipeline-reference";

/** Den importerte kategorien, som velger SSB-gruppe for ingredienser uten egen kobling. Korpuset vinner. */
const categoryById: ReadonlyMap<string, IngredientCategory> = new Map(
  [...loadPipelineReference().ingredientDrafts, ...matvaretabellenImport.ingredients].map(
    ({ id, category }) => [id, category] as const,
  ),
);

/** Prisene som gjelder i dag, likt for nettsiden og agent-API-et: gamle priser er justert eller utelatt. */
export function activePrices(
  snapshots: readonly IngredientPriceSnapshot[],
  now?: Date,
): PriceExpansion {
  return expandPriceSnapshots(snapshots, { now, categoryOf: (id) => categoryById.get(id) });
}
