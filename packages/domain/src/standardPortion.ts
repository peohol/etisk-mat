import type { ClarificationGrant } from "./agentClarification";
import { standardPortionNote } from "./cookingFat";
import { gramPerPieceFor, type PieceSizeText } from "./pieceSize";
import { displayToCanonical } from "./units";
import { type GramPerPieceBySize, type VariantWeight, weightFactsOfLine } from "./variantWeight";

/**
 * Standardporsjon for tilbehør «til servering» (ADR 0184 pkt. 8). Når redaksjonen har bestemt at
 * tilbehør uten mengde skal få én kildebelagt standardporsjon per person, regner koden ut mengden i gram
 * fra ingrediensens masse-faktatall (Matvaretabellens porsjonsmål): én telt del («skive») eller ett
 * stykke per porsjon, ellers kildens eget mål «porsjon» (ris: 55 g tørr). Aldri fra en LLM (prinsipp 9). Ren funksjon.
 */

/** Kildebelagte vekter for én enhet av ingrediensen (samme form som masse-faktaoppslaget gir). */
export interface PortionMassFacts {
  gramPerPiece?: number;
  /** Kildens vekt for små og store stykker (#918). */
  gramPerPieceBySize?: GramPerPieceBySize;
  /** Varianter som veier noe annet (bakepotet, makaroni). */
  variantWeights?: VariantWeight[];
  gramPerCountedUnit?: Record<string, number>;
  densityGramPerMl?: number;
  /** Matvaren stykkvekten er lånt fra, når ingrediensen mangler en egen (#1136). */
  pieceStandIn?: string;
  /** Matvaren skivevekten er lånt fra, når ingrediensen mangler en egen (#922). */
  sliceStandIn?: string;
  /** Kildens eget mål «porsjon», bare fra matvareraden ingrediensen selv bruker (#900). */
  servingPortion?: ServingPortion;
}

/** Kildens mål «porsjon» for en matvare, med navnet på matvaren målet er hentet fra. */
export interface ServingPortion {
  grams: number;
  foodName: string;
}

export interface StandardServingPortion {
  /** Total mengde for oppskriften, i gram (avrundet til hele gram). */
  grams: number;
  /** Vekten av én porsjonsenhet, i gram. */
  gramPerServing: number;
  /** Porsjonsenheten («skive», «stk», «porsjon»), for forklaring og kontroll. */
  unitLabel: string;
  /** Matvaren målet er hentet fra, når det er målet «porsjon» eller en lånt vekt. */
  foodName?: string;
  /** Vekten er lånt fra `foodName`, en lignende matvare (#922). */
  borrowed?: true;
}

/** Delene én person kan få én av ved siden av retten. En bukett brokkoli eller et salatblad er ikke en porsjon. */
export const SERVING_PARTS: readonly string[] = ["fedd", "skive", "båt"];

export const isServingPart = (countedUnit: string | undefined): boolean =>
  countedUnit !== undefined && SERVING_PARTS.includes(countedUnit);

/** Mengden i hele gram når hver porsjon får `gramPerServing`. */
export function gramsForServings(gramPerServing: number, servings: number): number {
  return Math.round(gramPerServing * servings);
}

/** Helsedirektoratets grønnsaksporsjon. Matvaretabellen har bare vekten av en desiliter salat, ikke en porsjon. */
const VEGETABLE_PORTION = {
  grams: 100,
  sourceId: "src-helsedir-kostrad",
  citation:
    "Helsedirektoratet, «Det bør tilbys grønnsaker og frukt/bær daglig» (0006-0002-cdb03e67-e363-46d3-8952-a2511945133b): «En porsjon (tilsvarende 100 gram) kan for eksempel være: en liten bolle med salat»",
} as const;

/** En porsjon per person som repo-eier har avgjort for et bestemt tilbehør uten mengde. */
export interface SidePortion {
  /** Tillatelsen en avgjort regel må gi. Kontrolløren ser den også som metoden mengden er regnet ut med. */
  grant: Extract<ClarificationGrant, "side_salad_portion" | "side_vegetable_portion">;
  /** Varen slik ingrediensen heter. */
  food: RegExp;
  gramPerServing: number;
  /** Porsjonen slik leseren ser den, foran «per person». */
  portion: string;
  sourceId: string;
  citation: string;
  /** Må linjen eller stegene si at varen serveres ved siden av? Salat uten mengde er nesten alltid tilbehør. */
  needsServingText: boolean;
}

/**
 * Tilbehør med en avgjort porsjon per person. Et nytt tilfelle er en ny rad.
 * - Salat (#957, ADR 0184 pkt. 19): avgjort 29.12.2026.
 * - Kokebanan og svarte bønner (#1140, ADR 0184 pkt. 20): 50 g av hver, avgjort 2.1.2027.
 */
const SIDE_PORTIONS: readonly SidePortion[] = [
  {
    grant: "side_salad_portion",
    // Retter som potetsalat og gresk salat er noe annet.
    food: /^(?:(?:blandet|grønn)\s+)?(?:blad|hjerte|isberg|romano|crispi|plukk|babyleaf)?salat(?:blanding)?(?:,|$)/iu,
    gramPerServing: VEGETABLE_PORTION.grams,
    portion: "én vanlig porsjon",
    sourceId: VEGETABLE_PORTION.sourceId,
    citation: VEGETABLE_PORTION.citation,
    needsServingText: false,
  },
  {
    grant: "side_vegetable_portion",
    food: /^(?:kokebanan(?:er)?|svarte\s+bønner)(?:,|$)/iu,
    gramPerServing: VEGETABLE_PORTION.grams / 2,
    portion: "en halv grønnsaksporsjon",
    sourceId: VEGETABLE_PORTION.sourceId,
    citation: VEGETABLE_PORTION.citation,
    needsServingText: true,
  },
];

/** Den avgjorte porsjonen for varen som tilbehør, eller `undefined`. */
export function sidePortionFor(name: string): SidePortion | undefined {
  return SIDE_PORTIONS.find(({ food }) => food.test(name.trim()));
}

const SERVING = "(?<!\\p{L})(?:server\\p{L}*|serve[ds]?|serving|tilbehør)(?!\\p{L})";
const INFLECTION = "(?:e|en|et|a|er|ene|ne|n|r|s)?(?!\\p{L})";

/**
 * Serveres varen ved siden av retten? Det må stå på linjen («til servering»), eller et trinn må si at retten
 * serveres med den: varen kommer etter serveringsordet i samme setning. Ellers er den en del av retten, og én
 * porsjon per person sier ikke hvor mye som går med (#978).
 */
export function isServedAlongside(
  name: string,
  lineTexts: readonly string[],
  steps: readonly string[],
): boolean {
  const serving = new RegExp(SERVING, "iu");
  if (lineTexts.some((text) => serving.test(text))) return true;
  // Selve varen er siste ord før et komma: «kokt ris» og «ris, kokt» er begge ris.
  const food = name
    .split(",")[0]!
    .match(/\p{L}+/gu)
    ?.at(-1);
  if (food === undefined) return false;
  const servedWith = new RegExp(`${SERVING}[^.!?]*(?<!\\p{L})${food}${INFLECTION}`, "iu");
  return steps.some((step) => servedWith.test(step));
}

/** Er tilbehøret bare pynt? Da er en hel porsjon for mye. */
export function mentionsDecoration(texts: readonly string[]): boolean {
  return texts.some((text) => /(?<!\p{L})(?:pynt|dekor|garnish|decorat)/iu.test(text));
}

const SIDE_PORTION_SOURCE = "porsjonen er fra Helsedirektoratet";

/** Notatet leseren ser: anslaget, kilden til porsjonen, og at en dressing uten mengde ikke er med. */
export function sidePortionNote(
  { portion }: Pick<SidePortion, "portion">,
  existingNote?: string | null,
): string {
  const note = standardPortionNote(existingNote, undefined, undefined, portion);
  if (note.includes(SIDE_PORTION_SOURCE)) return note;
  const dressing = /dressing/iu.test(note) ? ", og dressingen er ikke regnet med" : "";
  return `${note}; ${SIDE_PORTION_SOURCE}${dressing}`;
}

/**
 * Én porsjonsenhet per person. En telt del (f.eks. «skive») går foran et helt stykke, fordi den er den
 * minste naturlige porsjonen. Kildens mål «porsjon» brukes bare når varen verken har del eller stykke. Flere
 * mulige delenheter er tvetydig, og da gir funksjonen `null` (et menneske avgjør), som også når ingen vekt
 * finnes.
 */
export function standardServingPortion(
  facts: PortionMassFacts | null | undefined,
  servings: number,
): StandardServingPortion | null {
  if (!facts || !Number.isFinite(servings) || servings <= 0) return null;
  const counted = Object.entries(facts.gramPerCountedUnit ?? {}).filter(
    ([unit, grams]) => isServingPart(unit) && Number.isFinite(grams) && grams > 0,
  );
  let unit: [string, number] | undefined;
  if (counted.length === 1) unit = counted[0];
  else if (counted.length === 0 && facts.gramPerPiece !== undefined && facts.gramPerPiece > 0) {
    unit = ["stk", facts.gramPerPiece];
  } else if (counted.length === 0 && facts.servingPortion && facts.servingPortion.grams > 0) {
    unit = ["porsjon", facts.servingPortion.grams];
  }
  if (!unit) return null;
  const [unitLabel, gramPerServing] = unit;
  const standIn = { stk: facts.pieceStandIn, skive: facts.sliceStandIn }[unitLabel];
  return {
    grams: gramsForServings(gramPerServing, servings),
    gramPerServing,
    unitLabel,
    ...(unitLabel === "porsjon" ? { foodName: facts.servingPortion!.foodName } : {}),
    ...(standIn !== undefined ? { foodName: standIn, borrowed: true as const } : {}),
  };
}

/**
 * Vekten i gram av en oppskriftslinje med mengde, regnet ut av koden: gram direkte, volum via
 * kildebelagt tetthet, stykk via stykkvekt og telt del («skive») via delvekten. `null` når linjen
 * mangler mengde eller ingen kildebelagt vekt dekker enheten. Vekten linjen alt har fått gjennom en
 * kontrollert avgjørelse («1 brød» = 250 g, pkt. 14), går foran. Ren funksjon (ADR 0184 pkt. 9).
 */
export function lineGrams(
  line: PieceSizeText & {
    displayQuantity: number | null;
    displayUnit: string | null;
    countedUnit: string | null;
    canonicalGrams?: number;
  },
  facts: PortionMassFacts | null | undefined,
): number | null {
  const quantity = line.displayQuantity;
  if (quantity === null || !(quantity > 0)) return null;
  if (line.canonicalGrams !== undefined && line.canonicalGrams > 0) return line.canonicalGrams;
  switch (line.displayUnit) {
    case "g":
      return quantity;
    case "ml":
    case "ts":
    case "ss": {
      const ml = displayToCanonical(quantity, line.displayUnit).quantity;
      const density = facts && weightFactsOfLine(line, facts).densityGramPerMl;
      return density ? ml * density : null;
    }
    case "stk": {
      const perUnit =
        line.countedUnit !== null
          ? facts?.gramPerCountedUnit?.[line.countedUnit]
          : gramPerPieceFor(line, facts);
      return perUnit !== undefined && perUnit > 0 ? quantity * perUnit : null;
    }
    default:
      return null;
  }
}
