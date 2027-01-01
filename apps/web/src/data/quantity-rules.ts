import {
  IngredientQuantityRules,
  lineQuantityRule,
  RecipeQuantityRules,
  type ShelfLife,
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

/**
 * Dager fra varen åpnes, til resten ikke lenger kan planlegges brukt. Utelatt når vi ikke vet det. Gjelder tallet fra
 * varen ble kjøpt, vet vi ikke hvor mye av tiden som er gått når den åpnes.
 */
export function plannableDays(keeps: ShelfLife | undefined): number | undefined {
  return keeps?.from === "opened" && keeps.confidence >= LOWEST_CONFIDENCE
    ? keeps.days.low
    : undefined;
}

export const keepsDaysOf = (ingredientId: string): number | undefined =>
  plannableDays(ingredientRules[ingredientId]?.keeps);

/** Er vi ikke sikrere enn dette, ber vi brukeren sjekke datoen på resten. */
const CHECK_DATE_BELOW = 0.55;

/** Om brukeren bør se på datoen før resten brukes, fordi tallet vi planlegger etter, er usikkert. */
export const shouldCheckDate = (keeps: ShelfLife | undefined): boolean =>
  plannableDays(keeps) !== undefined && keeps!.confidence < CHECK_DATE_BELOW;

export const checkDateOf = (ingredientId: string): boolean =>
  shouldCheckDate(ingredientRules[ingredientId]?.keeps);

export { ingredientRules, recipeRules };
