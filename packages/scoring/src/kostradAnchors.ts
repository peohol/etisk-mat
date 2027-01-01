/**
 * Kostråd-anker-datasett (`kostrad-anchors@1.0.1`) – Helsedirektoratets nasjonale kostråd som
 * versjonert, kildebelagt referansedata for matgruppe-komponenten i helseskåren (ADR 0108).
 *
 * Dette er DETERMINISTISK referansedata transkribert fra kilden (ikke produsert av en LLM, jf.
 * CLAUDE.md-prinsipp 9), på samme måte som `referenceIntake.ts` (ADR 0102). Tallene er de kvantitative
 * målene i kostrådene (oppdatert 15.08.2024, NNR 2023). De gir den ETTERPRØVBARE forankringen for
 * styrken/retningen til matgruppe-signalet – men selve omregningen til en skår-skala er en egen,
 * versjonert beslutning (se `foodGroupAlignment.ts`); ankrene fabrikkerer ingen vekt.
 *
 * Provenans: Helsedirektoratet (`src-helsedir-kostrad`, godkjent for `scoring_methodology`, ADR 0077,
 * NLOD). De eksakte kostråd-sidene er ikke diskrete API-ressurser, så tallene er transkribert herfra
 * med kildelenke og `retrievedAt` (samme mønster som referanseverdiene i `referenceIntake.ts`).
 */

export const KOSTRAD_ANCHORS_VERSION = "kostrad-anchors@1.0.1";

export const KOSTRAD_SOURCE_RECORD_ID = "src-helsedir-kostrad";
export const KOSTRAD_PUBLISHER = "Helsedirektoratet";
export const KOSTRAD_LICENSE =
  "NLOD – fri bruk med kildeangivelse (oppgi Helsedirektoratet, ikke endre det faglige innholdet).";
/** Da tallene ble transkribert fra kilden (ISO-dato). Salt ble rettet fra 5 til 5,75 g etter ny lesing 27.12.2026. */
export const KOSTRAD_RETRIEVED_AT = "2026-06-26";

/** Kildelenker tallene er transkribert fra (gjengis ved attribusjon). */
export const KOSTRAD_SOURCE_URLS = [
  "https://www.helsedirektoratet.no/faglige-rad/kostradene-og-naeringsstoffer/kostrad-for-befolkningen",
  "https://www.helsedirektoratet.no/nyheter/dette-bor-du-spise--nye-nasjonale-kostrad-fra-helsedirektoratet",
] as const;

/** Retningen et kostråd peker: oppmuntret, begrenset eller nøytral. */
export type KostradDirection = "encouraged" | "limited" | "neutral";

export interface KostradAnchor {
  /** Matgruppe-/tema-nøkkel ankeret gjelder. */
  readonly key: string;
  /** Norsk etikett. */
  readonly label: string;
  /** Kostrådets kvantitative mål, gjengitt fra kilden (norsk tekst). */
  readonly target: string;
  /** Retningen rådet peker. */
  readonly direction: KostradDirection;
  /** Kort utdyping/forbehold. */
  readonly note?: string;
}

/**
 * De kvantitative kostråd-ankrene (2024-oppdaterte). Salt og tilsatt sukker er med som ankre, men
 * håndteres i sammensetnings­modellen (`health@1.2.1`), ikke i matgruppe-komponenten – tatt med her for
 * fullstendighet og sporbarhet, ikke for å telles to ganger.
 */
export const KOSTRAD_ANCHORS: readonly KostradAnchor[] = [
  {
    key: "vegetables_fruit_berries",
    label: "Grønnsaker, frukt og bær",
    target: "Minst 500 g per dag (gjerne 800 g)",
    direction: "encouraged",
    note: "Poteter regnes IKKE med i 500 g-anbefalingen (Helsedirektoratet) – behandles som nøytral stivelsesvare.",
  },
  {
    key: "legumes",
    label: "Belgvekster (bønner, linser, erter)",
    target: "Velg oftere; fremhevet plantebasert proteinkilde i 2024-rådene",
    direction: "encouraged",
  },
  {
    key: "wholegrain",
    label: "Fullkorn",
    target: "Minst 90 g fullkorn per dag",
    direction: "encouraged",
    note: "Økt fra 70–90 g i 2024-oppdateringen.",
  },
  {
    key: "fish_seafood",
    label: "Fisk og sjømat",
    target: "300–450 g per uke, hvorav minst 200 g fet fisk",
    direction: "encouraged",
  },
  {
    key: "nuts_seeds",
    label: "Nøtter og frø",
    target: "Moderat, daglig; gunstig fettkvalitet",
    direction: "encouraged",
  },
  {
    key: "red_meat",
    label: "Rødt kjøtt",
    target: "Inntil 350 g per uke (tilberedt vekt)",
    direction: "limited",
    note: "Senket fra 500 g i 2024-oppdateringen.",
  },
  {
    key: "processed_meat",
    label: "Bearbeidet kjøtt",
    target: "Spis minst mulig",
    direction: "limited",
    note: "WHO/IARC gruppe 1-karsinogen; strengeste «begrens»-rådet.",
  },
  {
    key: "added_sugar",
    label: "Tilsatt sukker / sukkerholdig drikke",
    target: "Under 10 E% (NNR); vann som drikke",
    direction: "limited",
    note: "Håndteres i sammensetnings­modellen (health@1.2.1), ikke i matgruppe-komponenten.",
  },
  {
    key: "salt",
    label: "Salt",
    target: "Høyst 5,75 g per dag",
    direction: "limited",
    note: "Håndteres i sammensetnings­modellen (health@1.2.1), ikke i matgruppe-komponenten.",
  },
];

/** Slår opp ett anker på nøkkel. */
export function kostradAnchor(key: string): KostradAnchor | undefined {
  return KOSTRAD_ANCHORS.find((a) => a.key === key);
}
