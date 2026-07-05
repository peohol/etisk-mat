// Visningsformatering av prisestimater (kroner). Faktatall fra Kassalapp – ikke en skår.
//
// Prisene er grove anslag, så vi viser dem med tilsvarende grov presisjon: rundet til to gjeldende
// siffer, der det andre sifferet rundes til nærmeste 5 (1,4 → 1,5; 19 → 20; 63 → 65; 143 → 150;
// 1387 → 1500). Det gir tall som er lette å forholde seg til, og som ikke ser mer presise ut enn de er.

/** Avrundingssteget for et beløp: nærmeste 5 på det andre gjeldende sifferet (1,4→0,5-steg, 143→50-steg). */
function priceStep(value: number): number {
  return 5 * 10 ** (Math.floor(Math.log10(Math.abs(value))) - 1);
}

/** Runder et beløp til to gjeldende siffer med nærmeste 5 på det andre sifferet (se modulhode). */
export function roundPriceDisplay(value: number): number {
  if (!Number.isFinite(value) || value === 0) return 0;
  return Math.round(value / priceStep(value)) * priceStep(value);
}

/** Norsk tallformat for et ALLEREDE avrundet beløp, uten unødvendige desimaler (ingen ny avrunding). */
function formatRoundedNok(rounded: number): string {
  // Rund vekk flyttalls-støy før visning (f.eks. 0,30000000000000004 → 0,3).
  return (Math.round(rounded * 100) / 100).toLocaleString("nb-NO", { maximumFractionDigits: 2 });
}

/** Norsk tallformat for et beløp, uten unødvendige desimaler: 1,5 / 20 / 150. */
export function formatNok(value: number): string {
  return formatRoundedNok(roundPriceDisplay(value));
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
    const lowRaw = price.priceRangeLowNok * scale;
    const highRaw = price.priceRangeHighNok * scale;
    // Generell spenn-regel: rund BEGGE ender etter avrundingsregelen til den MINSTE verdien (dens steg).
    // Fordi steget vokser med størrelsen, er min sitt steg det fineste – så hele spennet rundes på samme,
    // finere skala. Det hindrer at endene rundes ulikt (98 → nærmeste 5 = 100, men 106 → nærmeste 50 =
    // 100) og kollapser et reelt spenn til ett tall. Sammenfaller de likevel etter dette, er spennet
    // genuint smalere enn presisjonen – da vises den ene sammenfalte verdien.
    const base = Math.min(lowRaw, highRaw);
    const round =
      Number.isFinite(base) && base > 0
        ? (v: number): number => Math.round(v / priceStep(base)) * priceStep(base)
        : roundPriceDisplay; // degenerert (0/negativ/ikke-endelig): fall tilbake til enkel avrunding
    const low = round(lowRaw);
    const high = Math.max(low, round(highRaw));
    if (low !== high) return `ca. ${formatRoundedNok(low)}—${formatRoundedNok(high)} kr`;
    return `ca. ${formatRoundedNok(low)} kr`;
  }
  return `ca. ${formatNok(price.pricePerServingNok * scale)} kr`;
}
