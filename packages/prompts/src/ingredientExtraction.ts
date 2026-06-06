import { PROMPT_VERSIONS, SHARED_AGENT_RULES } from "./versions";

export interface IngredientExtractionContext {
  /** Tekst det skal trekkes ingredienser ut fra (f.eks. en standardisert oppskrift). */
  text: string;
}

/**
 * Placeholder-prompt for å trekke ut og normalisere ingredienser.
 * Gjør INGEN API-kall – returnerer kun selve prompt-teksten.
 */
export function ingredientExtractionPrompt(ctx: IngredientExtractionContext): string {
  return [
    `# Oppgave (versjon ${PROMPT_VERSIONS.ingredientExtraction})`,
    "Trekk ut ingredienser og normalisér til kanoniske navn på norsk bokmål.",
    "Produser JSON som validerer mot Ingredient/IngredientAlias-skjemaene i @etisk-mat/domain.",
    "",
    "## Regler",
    ...SHARED_AGENT_RULES.map((rule) => `- ${rule}`),
    "- Foreslå aliaser kun når de er reelle synonymer, ikke gjetting.",
    "",
    `## Tekst\n${ctx.text}`,
  ].join("\n");
}
