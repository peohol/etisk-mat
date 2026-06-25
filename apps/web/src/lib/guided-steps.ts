import "server-only";
import type { Ingredient, Recipe, RecipeStep } from "@etisk-mat/domain";
import { buildGuidedSteps } from "@etisk-mat/scoring";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { loadPublishedPipelineData } from "@/data/published-recipes";

/**
 * Autoritative strukturerte steg for en oppskrift (ADR 0026/0104).
 *
 * Foretrekker de LAGREDE `structuredSteps` (agent-genererte, autoritative) når de finnes, og faller
 * ellers tilbake til de DETERMINISTISK utledede stegene (`buildGuidedSteps`) – slik at både
 * visningssiden og matlagingsmodusen kan vise grupperte steg (Forberedelser/Tilbereding) med utstyr
 * per steg for ALLE oppskrifter, ikke bare de som er kjørt gjennom den nye pipelinen. Server-only
 * (drar inn skåringskoden + ingredienskorpuset).
 */

const ingredientsById: ReadonlyMap<string, Ingredient> = new Map<string, Ingredient>([
  ...matvaretabellenImport.ingredients.map((ingredient) => [ingredient.id, ingredient] as const),
  ...loadPublishedPipelineData().ingredientDrafts.map((ingredient) => [ingredient.id, ingredient] as const),
]);

export function resolveGuidedSteps(recipe: Recipe): RecipeStep[] {
  return recipe.structuredSteps ?? buildGuidedSteps({ recipe, ingredientsById });
}
