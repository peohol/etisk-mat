import { PROMPT_VERSIONS, SHARED_AGENT_RULES } from "./versions";

export interface RecipeStandardizationContext {
  /** Råtekst for oppskriften som skal standardiseres. */
  rawRecipeText: string;
  /** Kildebeskrivelse (provenance) som MÅ følge med i utdata. */
  sourceDescription: string;
}

/**
 * Placeholder-prompt for standardisering av en oppskrift til norsk bokmål og
 * tillatte enheter. Gjør INGEN API-kall – returnerer kun selve prompt-teksten.
 */
export function recipeStandardizationPrompt(ctx: RecipeStandardizationContext): string {
  return [
    `# Oppgave (versjon ${PROMPT_VERSIONS.recipeStandardization})`,
    "Du standardiserer en matoppskrift til norsk bokmål og tillatte enheter,",
    "og produserer JSON som validerer mot Recipe-skjemaet i @etisk-mat/domain.",
    "",
    "## Regler",
    ...SHARED_AGENT_RULES.map((rule) => `- ${rule}`),
    "",
    `## Kilde (provenance)\n${ctx.sourceDescription}`,
    "",
    `## Oppskrift (råtekst)\n${ctx.rawRecipeText}`,
  ].join("\n");
}
