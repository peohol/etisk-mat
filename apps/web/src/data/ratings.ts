import { RecipeRating } from "@etisk-mat/domain";

// VIKTIG: Dette er eksempel-stemmer (isExampleData). v1 har ingen database/innlogging, så ingen
// reelle brukere har stemt ennå. Visningen (snitt, antall, histogram) demonstrerer hvordan ekte
// rating skal se ut når stemmegivning kobles på senere. `distribution` er [1★, 2★, 3★, 4★, 5★].

const rawRatings = [
  { recipeId: "recipe-eggerore-gulrot", distribution: [1, 2, 5, 12, 8] as const },
  { recipeId: "recipe-rod-linsegryte", distribution: [0, 1, 4, 15, 22] as const },
  { recipeId: "recipe-mvt-linsegryte", distribution: [0, 0, 2, 7, 14] as const },
];

export const recipeRatings: RecipeRating[] = rawRatings.map((raw) =>
  RecipeRating.parse({ ...raw, distribution: [...raw.distribution], isExampleData: true }),
);

const ratingByRecipeId = new Map(recipeRatings.map((rating) => [rating.recipeId, rating]));

/** Eksempel-rating for en oppskrift (eller undefined hvis ingen finnes). */
export function ratingForRecipe(recipeId: string): RecipeRating | undefined {
  return ratingByRecipeId.get(recipeId);
}
