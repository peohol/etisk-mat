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
    let low = roundPriceDisplay(lowRaw);
    let high = Math.max(low, roundPriceDisplay(highRaw));
    // Et smalt bånd som krysser en tier-grense (f.eks. 98–106 kr) kan kollapse fordi endene rundes på
    // ULIK skala: 98 → nærmeste 5 (100), men 106 → nærmeste 50 (100). Da forsvinner et reelt spenn og
    // ser ut som ett tall. Når det skjer, rund begge ender på den FINERE felles skalaen så spennet vises.
    // Er de fortsatt like, er båndet genuint smalere enn presisjonen – da vises ett tall (som før).
    if (low === high && Number.isFinite(lowRaw) && lowRaw > 0 && highRaw > 0) {
      const step = Math.min(priceStep(lowRaw), priceStep(highRaw));
      low = Math.round(lowRaw / step) * step;
      high = Math.max(low, Math.round(highRaw / step) * step);
    }
    if (low !== high) return `ca. ${formatRoundedNok(low)}—${formatRoundedNok(high)} kr`;
    return `ca. ${formatRoundedNok(low)} kr`;
  }
  return `ca. ${formatNok(price.pricePerServingNok * scale)} kr`;
}
