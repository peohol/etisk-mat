import type { EvidenceItem, Ingredient, Recipe, RecipeIngredient } from "@etisk-mat/domain";

/** Inndata for å skåre én ingrediens: ingrediensen selv pluss tilhørende bevis. */
export interface IngredientScoringInput {
  ingredient: Ingredient;
  evidence: EvidenceItem[];
}

/** En oppskriftsingrediens koblet til full ingrediensdata og bevis. */
export interface ResolvedRecipeIngredient {
  recipeIngredient: RecipeIngredient;
  ingredient: Ingredient;
  evidence: EvidenceItem[];
}

/**
 * Inndata for å skåre en oppskrift.
 *
 * Vi tar bevisst inn UNDERLIGGENDE data (ingredienser, mengder, bevis),
 * ikke ferdige ingrediensskårer, slik at oppskriftsskår kan beregnes fra
 * grunndata og ikke som et naivt gjennomsnitt av ingrediensskårer.
 */
export interface RecipeScoringInput {
  recipe: Recipe;
  ingredients: ResolvedRecipeIngredient[];
}
