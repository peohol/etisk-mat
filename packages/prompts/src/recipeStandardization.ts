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
    '- "optional": true når kilden sier linjen kan sløyfes.',
    '- "isGarnish": true når ingrediensen er pynt/tilbehør, ikke del av selve retten.',
    "- Ikke gjett: utelat feltene når kilden ikke gir grunnlag.",
    "",
    "## Telte delenheter (ADR 0099)",
    "- Når en linje teller navngitte DELER av den hele varen – f.eks. «fedd» (hvitløk), «skive»",
    '  (brød), «båt» (løk) – sett "displayUnit": "stk" OG "countedUnit" med delenhetens navn på',
    '  bokmål ("fedd"/"skive"/"båt"). Standardvekten per stykk gjelder den HELE varen og må ikke',
    "  brukes på en delenhet.",
    '- Oppgi da en eksplisitt "canonicalQuantity" i gram (med "canonicalUnit": "g") basert på en',
    "  vanlig vekt for delenheten (et hvitløksfedd ≈ 3 g), slik at massen ikke overestimeres. Klarer",
    "  du ikke å anslå massen, utelat de kanoniske feltene (linjen får da ikke massebidrag).",
    '- "countedUnit" brukes KUN sammen med "stk". Det skiller seg fra "form" (hvordan en hel vare er',
    "  delt opp, f.eks. «i båter»), som ikke endrer at antallet teller hele varer.",
    "",
    "## Uspesifiserte mengder (ADR 0054)",
    "- Når kilden ikke mengdebestemmer en ingrediens, eller mengden styres av individuelle forhold",
    "  (formstørrelse, antall lag, smak – f.eks. lasagneplater, «masse basilikum», «salt etter behov»,",
    '  «olje til steking»): sett "unspecifiedQuantity": true og UTELAT displayQuantity, displayUnit,',
    "  canonicalQuantity og canonicalUnit.",
    "- ALDRI estimer eller finn på en mengde kilden ikke oppgir.",
    '- Legg kildens doseringshint i "note" på bokmål, f.eks. "etter behov", "masse", "til steking".',
    "",
    "## Seksjoner og ingredienser nevnt i trinnene (ADR 0054)",
    '- Har ekstraktet "ingredientSections" (eller råteksten tydelige deler som tilberedes hver for',
    '  seg), sett "section" på HVER linje i delen, med et kort seksjonsnavn på bokmål med stor',
    '  forbokstav (f.eks. "Tomatsaus", "Hvit saus"). Linjer utenfor seksjonene får ikke "section".',
    "- Bruker et trinn en ingrediens som mangler i ingredienslisten, LEGG den til i lista – med",
    '  "unspecifiedQuantity": true når kilden ikke oppgir mengden, og i seksjonen den naturlig hører',
    "  hjemme i (eller uten seksjon). Trinnene skal aldri bruke ingredienser som ikke står i lista.",
    "",
    `## Kilde (provenance)\n${ctx.sourceDescription}`,
    'Feltene "source", "createdAt" og "updatedAt" settes DETERMINISTISK av pipelinen',
    "(kilderegisteret + kandidaten) og overstyres uansett – UTELAT dem i svaret.",
    "",
    `## Oppskrift (ekstrakt eller råtekst)\n${ctx.rawRecipeText}`,
  ].join("\n");
}
