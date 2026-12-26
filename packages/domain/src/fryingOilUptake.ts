import { UnspecifiedQuantityNote } from "./recipe";
import { statesQuantity } from "./sourceQuantity";

/**
 * Olje til frityr (ADR 0184 pkt. 11). Oppskrifter skriver ofte bare «olje til frityrsteking», men
 * oljen maten tar opp, teller i helse- og klimaskåren. Når redaksjonen har bestemt at opptaket skal
 * regnes ut fra en godkjent kilde (regel med `grants: ["frying_oil_uptake"]`), regner koden ut
 * oljemengden fra et kildebelagt oljeinnhold i den stekte maten. Aldri fra en LLM (prinsipp 9).
 * Rene funksjoner.
 */

/** Et kildebelagt oljeopptak for en bestemt frityrstekt matrett. */
export interface FryingOilUptakeStudy {
  /** Kort id som lagres i forslaget, så kontrolløren ser hvilket tall som er brukt. */
  id: string;
  /** Matretten tallet er målt på. */
  product: string;
  /** Oppskriftene tallet brukes for (treffer tittelen, uten hensyn til store og små bokstaver). */
  titlePattern: RegExp;
  /**
   * Settes når retten ikke står i kilden og `product` er nærmeste lignende rett (regel 57c79a60). Da
   * ser kontrolløren og leseren hvilken rett tallet er hentet fra.
   */
  standIn?: true;
  /** Masse olje delt på massen av maten i `basis`, mellom 0 og 1. */
  oilFraction: number;
  /** Hva andelen regnes av: den ferdig stekte maten, eller den rå maten som legges i oljen. */
  basis: "fried" | "raw";
  /**
   * Ingrediensen som stekes (id), når tallet gjelder én råvare. Da teller bare linjene med den, ikke det
   * som tilsettes etter stekingen. Uten feltet stekes hele blandingen (`friedLines`).
   */
  friedIngredientId?: string;
  /** Kilde-id i kilderegisteret (packages/sources). */
  sourceId: string;
  /** Presis henvisning (tabell, rad) for kontroll. */
  citation: string;
  /** Stekeforholdene i studien. */
  conditions: string;
}

/**
 * Godkjente opptakstall. Nye retter legges til her med kilde når redaksjonen har godkjent kilden.
 * Angor 2023: ukledd falafel (kontroll), 23,96 % olje, tabell 1 («0% C») og tabell 2 («Control»).
 * Søtpotetfries (#751): pommes frites fra gatekjøkken som stedfortreder, regnet om til rå vekt med det
 * fettfrie tørrstoffet (100 − vann − fett), som er det samme før og etter steking.
 */
export const FRYING_OIL_UPTAKE_STUDIES: readonly FryingOilUptakeStudy[] = [
  {
    id: "angor-2023-falafel",
    product: "falafel",
    titlePattern: /\bfalaf(?:el|l)/i,
    oilFraction: 0.2396,
    basis: "fried",
    sourceId: "src-angor-2023-falafel",
    citation:
      "Angor 2023, «Reducing oil absorption of falafel balls …», Front. Sustain. Food Syst. 7:1156316, tabell 1 (0 % C) og tabell 2 (Control): 23,96 % olje i ukledd frityrstekt falafel.",
    conditions: "solsikkeolje, 180 ± 5 °C, 3 minutter",
  },
  {
    id: "mvt-06.738-sotpotetfries",
    product: "pommes frites",
    titlePattern: /\bsøtpotetfries/i,
    standIn: true,
    oilFraction: 0.075,
    basis: "raw",
    friedIngredientId: "ing-mvt-sotpotet",
    sourceId: "src-matvaretabellen",
    citation:
      "Matvaretabellen, «Pommes frites, gatekjøkken» (06.738: 39 g vann, 16,2 g fett) mot «Søtpotet, rå» (06.136: 79 g vann, 0,1 g fett). Fettfritt tørrstoff 20,9 / 44,8 × 16,2 − 0,1 = 7,5 g olje per 100 g rå søtpotet.",
    conditions: "gatekjøkken, ikke nærmere oppgitt",
  },
];

/**
 * Antakelsen når andelen gjelder den stekte maten (`basis: "fried"`), ordrett i forslaget: studien oppgir oljeandelen i den stekte maten, ikke
 * vekten før og etter. Koden regner derfor at stekt vekt ≈ rå vekt (vannet som damper bort ≈ oljen som
 * tas opp).
 */
export const FRIED_MASS_ASSUMPTION_NOTE =
  "Antakelse: stekt vekt regnes lik rå vekt av ingrediensene som stekes (vann som damper bort ≈ olje som tas opp).";

/** Står det i linjens egen tekst eller kildelinje at oljen er til frityr? */
export function mentionsDeepFrying(texts: readonly string[]): boolean {
  return texts.some((text) => /frityr|deep[-\s]?fr(?:y|ied)/i.test(text));
}

/** Opptakstallet for oppskriften: nøyaktig én studie må treffe tittelen, ellers `null`. */
export function fryingOilUptakeStudy(
  recipeTitle: string,
  studies: readonly FryingOilUptakeStudy[] = FRYING_OIL_UPTAKE_STUDIES,
): FryingOilUptakeStudy | null {
  const matches = studies.filter((study) => study.titlePattern.test(recipeTitle));
  return matches.length === 1 ? matches[0]! : null;
}

/**
 * Linjene som stekes når hele blandingen legges i oljen (`friedIngredientId` mangler): alle andre linjer enn oljen, unntatt valgfrie linjer og tilbehør med en fast
 * formulering («til servering», «etter smak» …), som ikke er en del av det som stekes.
 * Konservativt: har oppskriften mer enn én seksjon (f.eks. en egen saus), kan koden ikke vite hva som
 * stekes, og funksjonen gir `null` (et menneske avgjør). Ingen seksjon teller som en egen verdi.
 */
export function friedLines<
  T extends { position: number; optional: boolean; note: string | null; section: string | null },
>(lines: readonly T[], oilPosition: number): T[] | null {
  if (new Set(lines.map((line) => line.section ?? null)).size > 1) return null;
  const fixedPhrases = UnspecifiedQuantityNote.options;
  return lines.filter(
    (line) =>
      line.position !== oilPosition &&
      !line.optional &&
      !fixedPhrases.some((phrase) => (line.note ?? "").trim().toLowerCase().startsWith(phrase)),
  );
}

/** Oljen den stekte maten tar opp, i hele gram, fra rå vekt av det som stekes. */
export function fryingOilGrams(study: FryingOilUptakeStudy, friedGrams: number): number | null {
  const fraction = study.oilFraction;
  if (!(fraction > 0 && fraction < 1) || !(friedGrams > 0)) return null;
  return Math.round(fraction * friedGrams);
}

/**
 * Oppgir kildens egen ingrediensliste en mengde fett til steking («½ cup vegetable oil … for frying»,
 * «2 dl olje til steking»)? Da er kildens mengde fasit, og et utregnet opptak brukes ikke: opptaket kan
 * ikke være større enn oljen oppskriften bruker, og ofte er det grunn steking i panne, ikke frityr.
 * Standardiseringen kan miste en ikke-metrisk mengde og skrive «til frityrsteking», så sjekken leser
 * kildelinjene, ikke linjens notat. Ren funksjon: en linje teller når den oppgir en mengde
 * (`statesQuantity`) og nevner både fett og steking.
 */
export function sourceStatesFryingFatQuantity(sourceIngredientLines: readonly string[]): boolean {
  // Norske sammensetninger («rapsolje», «frityrfett») har fettordet til slutt.
  const fat = /\b(?:oil|fat|lard|shortening|ghee)\b|(?:olje|fett|smult)\b/i;
  const frying = /\b(?:fry|frying|fried|deep[- ]?fry\w*|frityr\w*|steking|steke|stek)\b/i;
  return sourceIngredientLines.some(
    (line) => statesQuantity(line) && fat.test(line) && frying.test(line),
  );
}
