import { HOME_COOK_QUESTION } from "./guidedStepGeneration";
import { PROMPT_VERSIONS, SHARED_AGENT_RULES } from "./versions";

export interface SkepticReviewContext {
  /** Hva som vurderes: en ingrediens eller en oppskrift. */
  subjectType: "ingredient" | "recipe";
  /** Kort beskrivelse av subjektet (navn/tittel og nøkkeldata). */
  subjectDescription: string;
  /** Oppsummering av evidenspakken: kilder, vurderinger, confidence, enheter, skårer. */
  evidenceSummary: string;
}

/**
 * Placeholder-prompt for skeptiker-agenten. Gjør INGEN API-kall – returnerer kun prompt-teksten.
 *
 * Skeptikerens eneste oppgave er å angripe evidenspakken og lete etter svakheter før publisering.
 * Output skal validere mot SkepticReview-skjemaet i @etisk-mat/domain. Røde flagg settes som
 * publishBlockers og MÅ gi status 'fail'.
 */
export function skepticReviewPrompt(ctx: SkepticReviewContext): string {
  const subjectLabel = ctx.subjectType === "recipe" ? "oppskrift" : "ingrediens";
  return [
    `# Oppgave (versjon ${PROMPT_VERSIONS.skepticReview})`,
    `Du er en skeptisk kvalitetsrevisor. Angrip evidenspakken for denne ${subjectLabel}en og let etter svakheter.`,
    "Produser JSON som validerer mot SkepticReview-skjemaet i @etisk-mat/domain.",
    "",
    "## Regler",
    ...SHARED_AGENT_RULES.map((rule) => `- ${rule}`),
    "- Du skal IKKE hente nye kilder. Vurder kun det som ligger i evidenspakken.",
    "",
    "## Let spesifikt etter",
    "- svak eller feilprioritert kildebruk (jf. kildehierarkiet)",
    "- sannsynlige merge-feil i ingrediensidentitet",
    "- oversettelsesfeil",
    ...(ctx.subjectType === "recipe"
      ? [
          "- ingredienslinjer som er koblet til en annen ingrediens enn kildelinjen mener (en annen sort,",
          "  art eller vare). Meld hver slik linje som et eget funn med category 'merge_identitet' og",
          "  linePosition = tallet i klammer. Bruk linePosition bare til dette. Meld ikke linjer merket som",
          "  kontrollert, og ikke at ingrediensen er mer generell enn kilden når sorten står i notatet. At kildelinjen",
          "  ikke er registrert, er ikke en feil; meld bare linjen når noe annet viser at den er feil.",
          `- en fremgangsmåte som ikke holder. Spør: «${HOME_COOK_QUESTION}» Se etter steg som mangler, står på feil plass`,
          "  eller ikke kan gjøres, opplysninger om trygg mat som er borte, unødvendige steg og boller, gjentakelser og",
          "  tungt språk. Meld det med category 'annet'. Det er kritisk bare når maten blir feil eller utrygg av å følge",
          "  stegene. Vanlig redskap som ikke er nevnt, ingredienser som går rett i retten uten egen bolle, og hakking",
          "  underveis er ikke feil, og fett uten mengde skal ikke veies.",
        ]
      : []),
    "- ugyldige enhetskonverteringer",
    "- overtolkning av observasjonelle studier",
    "- skjult usikkerhet og confidence som er høyere enn dekningen tilsier",
    "- konflikt mellom kilder",
    "- logiske feil i etikk-/skåringssammenslåing",
    "- tall som ser mer presise ut enn grunnlaget tillater",
    "",
    "## Statusregler",
    "- 'pass': ingen kritiske funn og ingen publiseringsblokkere.",
    "- 'pass_with_warnings': kun ikke-kritiske funn; ingen publiseringsblokkere.",
    "- 'fail': minst ett kritisk funn ELLER én publiseringsblokker. Røde flagg MÅ gi 'fail'.",
    "",
    `## Subjekt (${subjectLabel})\n${ctx.subjectDescription}`,
    "",
    `## Evidenspakke\n${ctx.evidenceSummary}`,
  ].join("\n");
}
