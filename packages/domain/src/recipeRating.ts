import { z } from "zod";
import { Id } from "./common";

/**
 * Brukerrating for en oppskrift (1–5 stjerner). I v1 finnes ingen database/innlogging,
 * så stemmene er tydelig merkede eksempeldata. Selve stemmegivningen kobles på senere.
 *
 * `distribution` er antall stemmer per stjernenivå, indeksert [1★, 2★, 3★, 4★, 5★].
 */
export const RecipeRating = z.object({
  recipeId: Id,
  distribution: z.tuple([
    z.number().int().nonnegative(),
    z.number().int().nonnegative(),
    z.number().int().nonnegative(),
    z.number().int().nonnegative(),
    z.number().int().nonnegative(),
  ]),
  isExampleData: z.boolean().default(false),
});
export type RecipeRating = z.infer<typeof RecipeRating>;

export interface RecipeRatingStats {
  /** Totalt antall stemmer. */
  count: number;
  /** Gjennomsnitt (0–5). 0 når det ikke finnes stemmer. */
  average: number;
}

/** Utleder antall stemmer og gjennomsnitt fra fordelingen. */
export function recipeRatingStats(rating: Pick<RecipeRating, "distribution">): RecipeRatingStats {
  const count = rating.distribution.reduce((sum, n) => sum + n, 0);
  if (count === 0) return { count: 0, average: 0 };
  const weighted = rating.distribution.reduce((sum, n, index) => sum + n * (index + 1), 0);
  return { count, average: weighted / count };
}
