import { RECIPE_CATEGORY_DIMENSIONS } from "@etisk-mat/domain";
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

/** Kategorilista fra domenepakken, så prompten alltid har det gjeldende settet. */
const CATEGORY_RULES = RECIPE_CATEGORY_DIMENSIONS.flatMap(
  ({ key, label, description, categories }) => [
    `- "${key}" (${label}): ${description}`,
    ...categories.map(({ id, label, criterion }) => `  - "${id}" = ${label}: ${criterion}`),
  ],
);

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
    '- "form": bearbeidingsform, f.eks. "kvernet", "malt", "finhakket", "i terninger", "revet".',
    '- "condition": tilstand, f.eks. "rå", "kokt", "hermetisert", "tørket", "frossen", "fersk".',
    "- Ta alltid med egenskaper som avgjør hva man skal kjøpe: kvernet eller helt kjøtt, malt eller helt krydder,",
    "  tørkede, kokte eller hermetiske belgfrukter, ferske, frosne eller hermetiske grønnsaker, avrent eller med lake.",
    '- "optional": true når kilden sier linjen kan sløyfes. Linjen skal med også når kilden ikke oppgir mengde.',
    '- "isGarnish": true når ingrediensen er pynt/tilbehør, ikke del av selve retten.',
    "- Ikke gjett: utelat feltene når kilden ikke gir grunnlag.",
    "",
    "## Telte delenheter (ADR 0099)",
    "- Når en linje teller navngitte DELER av den hele varen – f.eks. «fedd» (hvitløk), «skive»",
    "  (brød), «båt» (løk), «stilk» (stangselleri), «bukett» (brokkoli), «blad» (salat), «filet» (laks) –",
    '  sett "displayUnit": "stk" OG "countedUnit" med delenhetens navn på bokmål, i entall. Standardvekten',
    "  per stykk gjelder den HELE varen og må ikke brukes på en delenhet. Er ingrediensen selv delen",
    '  («kyllingfilet», «laurbærblad»), utelates "countedUnit".',
    '- Anslå ALDRI vekten av et stykke eller en del. Utelat "canonicalQuantity" og "canonicalUnit" på',
    '  "stk"-linjer, med mindre kildelinjen selv oppgir vekten («1 boks (400 g)»). Koden slår opp',
    "  vekten i kildebelagte fakta og fjerner anslag (#674).",
    '- "countedUnit" brukes KUN sammen med "stk". Det skiller seg fra "form" (hvordan en hel vare er',
    "  delt opp, f.eks. «i båter»), som ikke endrer at antallet teller hele varer.",
    "",
    "## Kildelinjer og mengder (kontrolleres av pipelinen)",
    '- Sett "sourceLines" på hver ingredienslinje: listen over linjene i ekstraktets "ingredientLines"',
    "  den bygger på, kopiert ORDRETT på kildespråket. Utelat feltet bare for en ingrediens som ikke",
    "  står i lista (f.eks. hentet fra et trinn).",
    "- Hver kildelinje som oppgir en mengde, skal gjenfinnes i en ingredienslinje som har mengde. Gi",
    "  hver kildelinje sin egen ingredienslinje; ikke slå sammen eller sløyf linjer.",
    "- Regn om mål som ikke er metriske: 1 cup = 237 ml, 1 fl oz = 30 ml, 1 pint = 473 ml, 1 oz = 28 g,",
    "  1 lb = 454 g. Oppgir kilden også gram eller ml («1 cup (240 ml)»), bruk det tallet. Volum blir ml;",
    "  ikke gjett vekten.",
    "- Oppgir kilden et intervall, bruk HØYESTE verdi: «2–3 tbsp» er 3 ss, «3–6 chili peppers» er 6 stk og",
    "  «1 can (14–16 oz)» er 454 g. Står det også en eksakt mengde, gjelder den («3 ea. (243–456 g)» er",
    '  3 stk). Ikke gjenta intervallet i "note"; pipelinen viser det for leseren.',
    '- Antall uten vekt («1 bunch», «1 can», «1 pakke», «juice of ½ lime»): "displayUnit": "stk", med',
    '  "countedUnit" for beholderen eller delen ("bunt", "boks", "pakke").',
    "",
    "## Porsjoner",
    '- Oppgir ekstraktet "servings", bruk nøyaktig det tallet. Mangler det, skriv et rimelig heltall',
    "  (feltet er påkrevd). Pipelinen merker det som et anslag og holder oppskriften tilbake (#674).",
    "",
    "## Tider og temperaturer (kontrolleres av pipelinen)",
    '- Utelat "totalTimeMinutes"; pipelinen henter samlet tid fra ekstraktet.',
    "- Trinnene skal bare ha tider og temperaturer kildens trinn oppgir. Oppgi alltid celsius:",
    "  regn om Fahrenheit (375 °F er 190 °C) og britisk gassmerke (gas mark 4 = 350 °F = 180 °C, og 25 °F per",
    "  merke). Behold intervaller («20–30 minutter»). Sier kilden bare «til de er møre» eller «middels varme»,",
    "  skriver du det uten tall.",
    '- Utelat også "scores", "pricePerServingNok" og "structuredSteps"; pipelinen lager dem.',
    "",
    "## Uspesifiserte mengder (ADR 0054)",
    "- Når kilden ikke mengdebestemmer en ingrediens, eller mengden styres av individuelle forhold",
    "  (formstørrelse, antall lag, smak – f.eks. lasagneplater, «masse basilikum», «salt etter behov»,",
    '  «olje til steking»): sett "unspecifiedQuantity": true og UTELAT displayQuantity, displayUnit,',
    "  canonicalQuantity og canonicalUnit.",
    "- ALDRI estimer eller finn på en mengde kilden ikke oppgir. Pipelinen avviser en mengde som ikke kan",
    "  leses ut av kildelinjen, også når et antall eller volum er gjort om til en gjettet vekt.",
    "- ALDRI bruk markøren når kildelinjen oppgir en mengde, heller ikke i utenlandske mål eller når",
    "  linjen også sier «for frying», «to taste» eller «optional»: «½ cup oil for frying» er 118 ml.",
    '- Tall i "note" regnes om med porsjonene. Et alternativ skrives med antall eller enhet («eller 2 små italienske',
    "  auberginer»). Gjenta ikke linjens egen mengde eller antall bokser. Skriv heller «med væsken» eller «uten væske».",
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
    "## Kategorier (#825)",
    'Sett "categories" med tre lister. Vurder hver liste for seg; den kan ha flere id-er. Ta bare med det',
    "som er vanlig bruk av retten, ikke alt som er mulig. Vurder porsjonen og hele oppskriften, ikke bare",
    "tittelen. Bruk bare id-ene under, og ta aldri med noe du er i tvil om. Finnes ingen som passer i",
    '"meals" eller "dishTypes", er lista tom. "servingRoles" skal ha minst én.',
    ...CATEGORY_RULES,
    '- "tags" er bare for andre egenskaper, med små bokstaver, f.eks. "gresk", "spansk" eller "kald".',
    "  Gjenta aldri en kategori der.",
    "",
    `## Kilde (provenance)\n${ctx.sourceDescription}`,
    'Feltene "source", "createdAt" og "updatedAt" settes DETERMINISTISK av pipelinen',
    "(kilderegisteret + kandidaten) og overstyres uansett – UTELAT dem i svaret.",
    "",
    `## Oppskrift (ekstrakt eller råtekst)\n${ctx.rawRecipeText}`,
  ].join("\n");
}
