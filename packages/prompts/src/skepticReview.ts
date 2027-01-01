import {
  COOKING_GOAL,
  FIRST_TIME_QUESTION,
  HOME_COOK_QUESTION,
  KITCHEN_WALKTHROUGH,
} from "./practicalCooking";
import { PROMPT_VERSIONS, SHARED_AGENT_RULES } from "./versions";

export interface SkepticReviewContext {
  /** Hva som vurderes: en ingrediens eller en oppskrift. */
  subjectType: "ingredient" | "recipe";
  /** Kort beskrivelse av subjektet (navn/tittel og nøkkeldata). */
  subjectDescription: string;
  /** Oppsummering av evidenspakken: kilder, vurderinger, confidence, enheter, skårer. */
  evidenceSummary: string;
}

/** Kontrollen av fremgangsmåten: gjør den, i tankene, i stedet for å lese den. */
const PRACTICAL_REVIEW = [
  "## Praktisk gjennomgang av fremgangsmåten",
  ...COOKING_GOAL,
  ...KITCHEN_WALKTHROUGH,
  `Svar deretter på: «${HOME_COOK_QUESTION}» og «${FIRST_TIME_QUESTION}»`,
  "- Meld det som gjør retten tungvint eller stressende å lage, med category 'arbeidsflyt' og critical false: ett funn per",
  "  problem, med hvilket steg det gjelder, hva som skjer på kjøkkenet, og hva som bør endres. Stegene skrives da på nytt",
  "  før publisering, så meld bare det en kokk faktisk ville merket. Har du ingen slike funn, melder du ingen.",
  "- Blir maten feil eller utrygg av å følge stegene (et steg mangler, tiden er feil, råd om trygg mat er borte), er funnet",
  "  kritisk og har category 'annet'. Småting i ordlyden meldes også med 'annet', men er ikke kritiske.",
  "- Dette er ikke feil: vanlig redskap som ikke er nevnt, ingredienser som går rett i retten uten egen bolle, klargjøring",
  "  underveis når ingenting haster eller noe småkoker lenge av seg selv, fett uten mengde, og enkle retter uten",
  "  egen klargjøringsdel. Ikke be om flere boller, steg eller oppmålinger enn arbeidet blir lettere av.",
  "- Evidenspakken kan ha rekkefølgen appen bruker i ventetiden. Meld med category 'annet' (ikke kritisk) når den kan gi et",
  "  dårlig råd: et steg som mangler noe det må vente på, noe som krever tilsyn, men er oppgitt å passe seg selv, eller noe",
  "  som ikke tåler å gjøres tidligere. Anslåtte minutter som er litt feil, er ikke et funn.",
  "- Evidenspakken kan ha automatiske merker for arbeidsflyten. Vurder hvert av dem selv. De er tips, ikke feil.",
  "",
];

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
          "- en fremgangsmåte som ikke holder i praksis (se den praktiske gjennomgangen under)",
        ]
      : []),
    "- ugyldige enhetskonverteringer",
    "- overtolkning av observasjonelle studier",
    "- skjult usikkerhet og confidence som er høyere enn dekningen tilsier",
    "- konflikt mellom kilder",
    "- logiske feil i etikk-/skåringssammenslåing",
    "- tall som ser mer presise ut enn grunnlaget tillater",
    "",
    ...(ctx.subjectType === "recipe" ? PRACTICAL_REVIEW : []),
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
