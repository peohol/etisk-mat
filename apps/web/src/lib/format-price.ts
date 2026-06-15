// Visningsformatering av prisestimater (kroner). Faktatall fra Kassalapp – ikke en skår.
//
// Prisene er grove anslag, så vi viser dem med tilsvarende grov presisjon: rundet til to gjeldende
// siffer, der det andre sifferet rundes til nærmeste 5 (1,4 → 1,5; 19 → 20; 63 → 65; 143 → 150;
// 1387 → 1500). Det gir tall som er lette å forholde seg til, og som ikke ser mer presise ut enn de er.

/** Runder et beløp til to gjeldende siffer med nærmeste 5 på det andre sifferet (se modulhode). */
export function roundPriceDisplay(value: number): number {
  if (!Number.isFinite(value) || value === 0) return 0;
  const step = 5 * 10 ** (Math.floor(Math.log10(Math.abs(value))) - 1);
  return Math.round(value / step) * step;
}

/** Norsk tallformat for et (allerede passe grovt) beløp, uten unødvendige desimaler: 1,5 / 20 / 150. */
export function formatNok(value: number): string {
  const rounded = roundPriceDisplay(value);
  // Rund vekk flyttalls-støy før visning (f.eks. 0,30000000000000004 → 0,3).
  return (Math.round(rounded * 100) / 100).toLocaleString("nb-NO", { maximumFractionDigits: 2 });
}

/**
 * Bygger en kr-etikett for et pris-ESTIMAT per porsjon. Viser et spenn («ca. 4—10 kr») når et bånd
 * finnes, ellers ett tall («ca. 6 kr»). Lang tankestrek (—) for lesbarhet. `scale` (f.eks. kalori-
 * skalering) ganges inn før avrunding. Returnerer `null` når det ikke finnes noen pris.
 */
export function priceEstimateLabel(
  price: { pricePerServingNok?: number; priceRangeLowNok?: number; priceRangeHighNok?: number },
  scale = 1,
): string | null {
  if (price.pricePerServingNok == null) return null;
  if (price.priceRangeLowNok != null && price.priceRangeHighNok != null) {
    const low = roundPriceDisplay(price.priceRangeLowNok * scale);
    const high = Math.max(low, roundPriceDisplay(price.priceRangeHighNok * scale));
    if (low !== high) return `ca. ${formatNok(low)}—${formatNok(high)} kr`;
    return `ca. ${formatNok(low)} kr`;
  }
  return `ca. ${formatNok(price.pricePerServingNok * scale)} kr`;
}
