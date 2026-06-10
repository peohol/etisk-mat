import { PROMPT_VERSIONS, SHARED_AGENT_RULES } from "./versions";

export interface IngredientExtractionContext {
  /**
   * Én ingrediensreferanse som skal normaliseres til ett kanonisk Ingredient-objekt,
   * f.eks. en enkelt ingredienslinje ("60 g revet gulrot") eller et rånavn ("gulrot").
   * Den fulle ingredienslisten for en oppskrift kommer fra standardiseringssteget
   * (`Recipe.ingredients[]`); dette steget kanoniserer én ingrediens om gangen.
   */
  text: string;
}

/**
 * Placeholder-prompt for å normalisere ÉN ingrediens til ett kanonisk Ingredient-objekt.
 * Gjør INGEN API-kall – returnerer kun selve prompt-teksten.
 *
 * Utdata-formen er bevisst nøyaktig ett Ingredient-objekt (ikke en liste eller wrapper), slik at
 * den matcher valideringen i build-ingredient-workflowen. Aliaser (IngredientAlias) håndteres som
 * et eget, senere kanoniseringssteg og inngår ikke her.
 */
export function ingredientExtractionPrompt(ctx: IngredientExtractionContext): string {
  return [
    `# Oppgave (versjon ${PROMPT_VERSIONS.ingredientExtraction})`,
    "Normalisér ingrediensreferansen under til ÉN kanonisk ingrediens på norsk bokmål.",
    "Produser nøyaktig ETT JSON-objekt som validerer mot Ingredient-skjemaet i @etisk-mat/domain.",
    "Ikke returner en liste, et array eller et wrapper-objekt – kun selve Ingredient-objektet.",
    "",
    "## Regler",
    ...SHARED_AGENT_RULES.map((rule) => `- ${rule}`),
    "",
    `## Ingrediensreferanse\n${ctx.text}`,
  ].join("\n");
}
