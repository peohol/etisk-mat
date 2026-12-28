import { gramPerPieceFor, type GramPerPieceBySize, type PieceSizeText } from "./pieceSize";
import { displayToCanonical } from "./units";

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
  gramPerCountedUnit?: Record<string, number>;
  densityGramPerMl?: number;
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
  /** Matvaren målet er hentet fra, når det er målet «porsjon» eller en lånt skivevekt. */
  foodName?: string;
  /** Vekten er lånt fra `foodName`, en lignende matvare (#922). */
  borrowed?: true;
}

/** Mengden i hele gram når hver porsjon får `gramPerServing`. */
export function gramsForServings(gramPerServing: number, servings: number): number {
  return Math.round(gramPerServing * servings);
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
    ([, grams]) => Number.isFinite(grams) && grams > 0,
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
  return {
    grams: gramsForServings(gramPerServing, servings),
    gramPerServing,
    unitLabel,
    ...(unitLabel === "porsjon" ? { foodName: facts.servingPortion!.foodName } : {}),
    ...(unitLabel === "skive" && facts.sliceStandIn !== undefined
      ? { foodName: facts.sliceStandIn, borrowed: true as const }
      : {}),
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
      return facts?.densityGramPerMl ? ml * facts.densityGramPerMl : null;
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
