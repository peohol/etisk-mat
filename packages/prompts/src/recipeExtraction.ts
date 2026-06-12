import { PROMPT_VERSIONS, SHARED_AGENT_RULES } from "./versions";

export interface RecipeExtractionContext {
  /** Råinnhold fra en GODKJENT kilde (tekst/HTML fra snapshotet). */
  rawSourceContent: string;
  /** URL-en innholdet ble hentet fra (skal med i utdata som provenance). */
  sourceUrl: string;
}

/**
 * Ekstraksjons-prompt (ADR 0052 steg 4): trekker KUN strukturerte fakta ut av råkilden,
 * på kildespråket og uten omskriving. Oversettelse/stil skjer i standardiseringssteget.
 * Bygger kun tekst – ingen API-kall.
 */
export function recipeExtractionPrompt(ctx: RecipeExtractionContext): string {
  return [
    `# Oppgave (versjon ${PROMPT_VERSIONS.recipeExtraction})`,
    "Du trekker ut de strukturerte FAKTAENE i en oppskrift fra råinnhold, og produserer JSON",
    "som validerer mot ExtractedRecipe-skjemaet i @etisk-mat/domain.",
    "",
    "## Regler",
    ...SHARED_AGENT_RULES.map((rule) => `- ${rule}`),
    "- Behold KILDESPRÅKET og kildens ordlyd i ingredienslinjer og trinn – ikke oversett, ikke omskriv.",
    "- Ta KUN med fakta: tittel, ingredienslinjer, trinn (handlingene i fremgangsmåten), porsjoner,",
    "  total tid i minutter og kategori når kilden oppgir det.",
    "- ALDRI ta med beskrivende prosa, anekdoter, historier, kommentarer, ernæringspåstander eller",
    "  bildetekster – slikt er opphavsrettslig vernet og skal ikke inn i datasettet (ADR 0051).",
    "- Finnes det ikke en komplett oppskrift i innholdet (både ingredienser og trinn), svar med JSON-",
    '  objektet {"error": "ingen komplett oppskrift funnet"} i stedet.',
    "",
    "## Utdata",
    "Returner KUN ett JSON-objekt med feltene:",
    '  "title" (streng, kildens tittel uendret),',
    '  "language" (BCP 47-kode for kildespråket, f.eks. "en" eller "nb"),',
    '  "ingredientLines" (liste av strenger, én per ingredienslinje, kildens ordlyd),',
    '  "steps" (liste av strenger, kun handlingene),',
    '  "servings" (heltall, valgfri), "totalTimeMinutes" (heltall, valgfri),',
    '  "category" (streng, valgfri, kildens ordlyd),',
    `  "sourceUrl" (nøyaktig "${ctx.sourceUrl}").`,
    "",
    `## Kilde-URL\n${ctx.sourceUrl}`,
    "",
    `## Råinnhold\n${ctx.rawSourceContent}`,
  ].join("\n");
}
