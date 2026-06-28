// Aggregerer ingrediensenes «typiske spenn» (kr/kg-bånd) opp til et kr/porsjon-spenn for en oppskrift.
// Hovedtallet (kr/porsjon) beregnes som før av estimateRecipePricePerServing; dette legger på et
// spenn som speiler hvor mye merke-/varevalg kan flytte totalen: summen av ingrediensenes lave bånd
// til summen av de høye. Ingredienser uten bånd bidrar med hovedtallet sitt i begge ender (ingen
// kunstig bredde). Ren funksjon (testbar, ingen I/O).

export interface PriceRangeLine {
  /** Ingrediensens enhetspris (kr/kg) som hovedtallet/bidraget bygger på. */
  nokPerKg: number;
  /** Linjens bidrag til kr per porsjon (hovedtall). */
  costPerServingNok: number;
}

export interface PriceRangeBand {
  nokPerKgLow?: number;
  nokPerKgHigh?: number;
}

export interface RecipePriceRange {
  lowNok: number;
  highNok: number;
  /** True hvis minst én ingrediens hadde et faktisk bånd (ellers er low == high == hovedtall). */
  hasBand: boolean;
}

/**
 * Summerer per-ingrediens-bidragene til et kr/porsjon-spenn. For hver linje skaleres hovedtall-
 * bidraget med båndets forhold til hovedtallet (low/central og high/central), slik at massen og
 * porsjonsdelingen arves fra hovedtallet. Returnerer `undefined` for tom liste.
 */
export function aggregateRecipePriceRange(
  lines: readonly PriceRangeLine[],
  bandByLine: readonly PriceRangeBand[],
): RecipePriceRange | undefined {
  if (lines.length === 0) return undefined;
  let lowNok = 0;
  let highNok = 0;
  let hasBand = false;
  lines.forEach((line, i) => {
    const band = bandByLine[i];
    const central = line.nokPerKg;
    const hasValidBand =
      band?.nokPerKgLow != null &&
      band?.nokPerKgHigh != null &&
      Number.isFinite(central) &&
      central > 0;
    if (hasValidBand) {
      hasBand = true;
      lowNok += line.costPerServingNok * (band!.nokPerKgLow! / central);
      highNok += line.costPerServingNok * (band!.nokPerKgHigh! / central);
    } else {
      lowNok += line.costPerServingNok;
      highNok += line.costPerServingNok;
    }
  });
  return { lowNok, highNok, hasBand };
}
