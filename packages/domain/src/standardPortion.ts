/**
 * Standardporsjon for tilbehør «til servering» (ADR 0184 pkt. 8). Når redaksjonen har bestemt at
 * tilbehør uten mengde skal få én kildebelagt standardporsjon per person, regner koden ut mengden i gram
 * fra ingrediensens masse-faktatall (Matvaretabellens porsjonsmål): én telt del («skive») eller ett
 * stykke per porsjon. Aldri fra en LLM (prinsipp 9). Ren funksjon.
 */

/** Kildebelagte vekter for én enhet av ingrediensen (samme form som masse-faktaoppslaget gir). */
export interface PortionMassFacts {
  gramPerPiece?: number;
  gramPerCountedUnit?: Record<string, number>;
}

export interface StandardServingPortion {
  /** Total mengde for oppskriften, i gram (avrundet til hele gram). */
  grams: number;
  /** Vekten av én porsjonsenhet, i gram. */
  gramPerServing: number;
  /** Porsjonsenheten («skive», «stk»), for forklaring og kontroll. */
  unitLabel: string;
}

/**
 * Én porsjonsenhet per person. En telt del (f.eks. «skive») går foran et helt stykke, fordi den er den
 * minste naturlige porsjonen. Flere mulige delenheter er tvetydig, og da gir funksjonen `null` (et
 * menneske avgjør), som også når ingen vekt finnes.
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
  }
  if (!unit) return null;
  const [unitLabel, gramPerServing] = unit;
  return { grams: Math.round(gramPerServing * servings), gramPerServing, unitLabel };
}
