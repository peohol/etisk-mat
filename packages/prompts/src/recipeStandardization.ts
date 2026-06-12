import { PROMPT_VERSIONS, SHARED_AGENT_RULES } from "./versions";
import { RECIPE_STYLE_RULES } from "./styleGuide";

export interface RecipeStandardizationContext {
  /**
   * Oppskriften som skal standardiseres: typisk ExtractedRecipe-JSON fra ekstraksjonssteget
   * (ADR 0052), men rå oppskriftstekst støttes også (manuell registrering).
   */
  rawRecipeText: string;
  /** Kildebeskrivelse (provenance) som MÅ følge med i utdata. */
  sourceDescription: string;
}

/**
 * Standardiserings-prompt (ADR 0052 steg 5): oversetter til norsk bokmål, normaliserer enheter
 * og omskriver til stilguiden (`RECIPE_STYLE_RULES`). Gjør INGEN API-kall – bygger kun tekst.
 */
export function recipeStandardizationPrompt(ctx: RecipeStandardizationContext): string {
  return [
    `# Oppgave (versjon ${PROMPT_VERSIONS.recipeStandardization})`,
    "Du standardiserer en matoppskrift til norsk bokmål og tillatte enheter,",
    "og produserer JSON som validerer mot Recipe-skjemaet i @etisk-mat/domain.",
    "Inndata er typisk et strukturert ekstrakt (ExtractedRecipe-JSON) på kildespråket.",
    "",
    "## Regler",
    ...SHARED_AGENT_RULES.map((rule) => `- ${rule}`),
    "",
    "## Stilguide (alle publiserte tekster skal følge denne)",
    ...RECIPE_STYLE_RULES.map((rule) => `- ${rule}`),
    "",
    "## Ingrediensparsing (fyll parser-feltene per ingredienslinje når det fremgår av kilden)",
    '- "form": bearbeidingsform, f.eks. "finhakket", "i terninger", "revet".',
    '- "condition": tilstand, f.eks. "rå", "kokt", "hermetisert", "tørket".',
    '- "optional": true når linjen er valgfri («kan sløyfes», «etter smak»).',
    '- "isGarnish": true når ingrediensen er pynt/tilbehør, ikke del av selve retten.',
    "- Ikke gjett: utelat feltene når kilden ikke gir grunnlag.",
    "",
    `## Kilde (provenance)\n${ctx.sourceDescription}`,
    "",
    `## Oppskrift (ekstrakt eller råtekst)\n${ctx.rawRecipeText}`,
  ].join("\n");
}
