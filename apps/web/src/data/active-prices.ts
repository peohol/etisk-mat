import type { Ingredient, IngredientCategory, IngredientPriceSnapshot } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import {
  expandPriceSnapshots,
  SSB_GROUP_BY_INGREDIENT,
  type PriceExpansion,
} from "@etisk-mat/public-data";
import { loadPipelineReference } from "@/data/pipeline-reference";

/** Den importerte kategorien, som velger SSB-gruppe for ingredienser uten egen kobling. Korpuset vinner. */
const categoryById: ReadonlyMap<string, IngredientCategory> = new Map(
  [...loadPipelineReference().ingredientDrafts, ...matvaretabellenImport.ingredients].map(
    ({ id, category }) => [id, category] as const,
  ),
);

/** Om en ingrediens med pris bare finnes i databasen, så kategorien må leses derfra. */
export function needsDatabaseCategories(snapshots: readonly IngredientPriceSnapshot[]): boolean {
  return snapshots.some(
    ({ ingredientId }) =>
      !(ingredientId in SSB_GROUP_BY_INGREDIENT) && !categoryById.has(ingredientId),
  );
}

/** Prisene som gjelder i dag, likt for nettsiden og agent-API-et: gamle priser er justert eller utelatt. */
export function activePrices(
  snapshots: readonly IngredientPriceSnapshot[],
  options: {
    now?: Date;
    /** Ingrediensene som bare finnes i databasen (`needsDatabaseCategories`). */
    databaseIngredients?: readonly Pick<Ingredient, "id" | "category">[];
  } = {},
): PriceExpansion {
  const databaseCategories = new Map(
    options.databaseIngredients?.map(({ id, category }) => [id, category] as const),
  );
  return expandPriceSnapshots(snapshots, {
    now: options.now,
    categoryOf: (id) => categoryById.get(id) ?? databaseCategories.get(id),
  });
}
