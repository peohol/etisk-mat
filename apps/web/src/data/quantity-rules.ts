import {
  IngredientQuantityRules,
  lineQuantityRule,
  RecipeQuantityRules,
  type LineQuantityRule,
} from "@etisk-mat/domain";
import ingredientRulesJson from "../../../../data/quantities/ingredients.json";
import recipeRulesJson from "../../../../data/quantities/recipes.json";

/**
 * Hvordan mengdene kan justeres når en oppskrift skaleres (#998). Verdiene eies av Kunnskap og ligger i
 * `data/quantities/`. De følger med linjene i visningsmodellen, så nettleseren aldri trenger hele fila.
 */
const ingredientRules = IngredientQuantityRules.parse(ingredientRulesJson);
const recipeRules = RecipeQuantityRules.parse(recipeRulesJson);

export const quantityRuleFor = (
  recipeId: string,
  line: Parameters<typeof lineQuantityRule>[0],
): LineQuantityRule =>
  lineQuantityRule(line, ingredientRules[line.ingredientId], recipeRules[recipeId]);

/** Mengder i notater og steg som står fast, bare når oppskriften har noen. */
export function fixedAmountsOf(recipeId: string): { fixedAmounts?: readonly string[] } {
  const fixedAmounts = recipeRules[recipeId]?.fixedAmounts;
  return fixedAmounts ? { fixedAmounts } : {};
}

/** Er vi mindre sikre enn dette på holdbarheten, planlegges resten som om den er ukjent. */
const LOWEST_CONFIDENCE = 0.5;

/** Dager resten av en åpnet eller kjøpt vare kan planlegges brukt. Utelatt når vi ikke vet det. */
export function keepsDaysOf(ingredientId: string): number | undefined {
  const keeps = ingredientRules[ingredientId]?.keeps;
  return keeps && keeps.confidence >= LOWEST_CONFIDENCE ? keeps.days.low : undefined;
}

export { ingredientRules, recipeRules };
