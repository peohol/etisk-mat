// Visningsformatering av prisestimater (kroner). Faktatall fra Kassalapp – ikke en skår.
//
// Prisene er grove anslag, så vi viser dem med tilsvarende grov presisjon: rundet til to gjeldende
// siffer, der det andre sifferet rundes til nærmeste 5 (1,4 → 1,5; 19 → 20; 63 → 65; 143 → 150;
// 1387 → 1500). Det gir tall som er lette å forholde seg til, og som ikke ser mer presise ut enn de er.

import type { RecipeView } from "@/lib/recipe-data";
import { ingredientNameList } from "@/lib/text";

/** Avrundingssteget for et beløp: nærmeste 5 på det andre gjeldende sifferet (1,4→0,5-steg, 143→50-steg). */
function priceStep(value: number): number {
  return 5 * 10 ** (Math.floor(Math.log10(Math.abs(value))) - 1);
}

/** Runder et beløp til to gjeldende siffer med nærmeste 5 på det andre sifferet (se modulhode). */
export function roundPriceDisplay(value: number): number {
  if (!Number.isFinite(value) || value === 0) return 0;
  return Math.round(value / priceStep(value)) * priceStep(value);
}

/** Rund vekk flyttalls-støy fra et allerede avrundet beløp (f.eks. 0,30000000000000004 → 0,3). */
function stripFloatNoise(rounded: number): number {
  return Math.round(rounded * 100) / 100;
}

/** Norsk tallformat for et ALLEREDE avrundet beløp, uten unødvendige desimaler (ingen ny avrunding). */
function formatRoundedNok(rounded: number): string {
  return stripFloatNoise(rounded).toLocaleString("nb-NO", { maximumFractionDigits: 2 });
}

/** Norsk tallformat for et beløp, uten unødvendige desimaler: 1,5 / 20 / 150. */
export function formatNok(value: number): string {
  return formatRoundedNok(roundPriceDisplay(value));
}

/** Et pris-estimat slik det vises: avrundede ender (`low === high` når det vises som ett tall). */
export interface PriceEstimateDisplay {
  low: number;
  high: number;
}

/**
 * De avrundede tallene et pris-ESTIMAT per porsjon vises med. Spenn når et bånd finnes, ellers ett
 * tall. `scale` (f.eks. kalori-skalering) ganges inn før avrunding. `null` når det ikke finnes noen
 * pris. Felles for visning (`priceEstimateLabel`) og sortering, så like etiketter gir lik rang.
 */
export function priceEstimateDisplay(
  price: { pricePerServingNok?: number; priceRangeLowNok?: number; priceRangeHighNok?: number },
  scale = 1,
): PriceEstimateDisplay | null {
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
    const low = stripFloatNoise(round(lowRaw));
    const high = Math.max(low, stripFloatNoise(round(highRaw)));
    return { low, high };
  }
  const single = stripFloatNoise(roundPriceDisplay(price.pricePerServingNok * scale));
  return { low: single, high: single };
}

/**
 * Bygger en kr-etikett for et pris-ESTIMAT per porsjon. Viser et spenn («ca. 4—10 kr») når et bånd
 * finnes, ellers ett tall («ca. 6 kr»). Lang tankestrek (—) for lesbarhet. Returnerer `null` når det
 * ikke finnes noen pris.
 */
export function priceEstimateLabel(
  price: { pricePerServingNok?: number; priceRangeLowNok?: number; priceRangeHighNok?: number },
  scale = 1,
): string | null {
  const shown = priceEstimateDisplay(price, scale);
  if (shown == null) return null;
  if (shown.low !== shown.high)
    return `ca. ${formatRoundedNok(shown.low)}—${formatRoundedNok(shown.high)} kr`;
  return `ca. ${formatRoundedNok(shown.low)} kr`;
}

/** Forklaringen når prisen er en gammel butikkpris justert med SSBs prisindeks. */
export function estimatedPriceText(names: readonly string[]): string {
  return `Prisen for ${ingredientNameList(names)} er anslått: vi har ingen fersk butikkpris, så den siste er justert for prisutviklingen med tall fra Statistisk sentralbyrå (SSB).`;
}

/** Forbeholdet når prisen kan være gammel, men ikke kan justeres. */
export function unadjustedPriceText(names: readonly string[]): string {
  return `Prisen for ${ingredientNameList(names)} kan være gammel, og vi kan ikke justere den, så dagens pris kan være en annen.`;
}

/**
 * Det prisen er uten. Et minstemål er den bare når en vare med oppgitt mengde mangler pris. Salt etter smak og et laurbærblad
 * har ingen pris å savne (samme regel som «Mest for pengene»).
 */
export function missingPriceNote({
  priceComplete,
  comparablePriceNok,
  priceMissingIngredients: names,
}: Pick<RecipeView, "priceComplete" | "comparablePriceNok" | "priceMissingIngredients">): {
  minimum: boolean;
  text: string;
} | null {
  if (priceComplete !== false) return null;
  if (comparablePriceNok === undefined)
    return {
      minimum: true,
      text:
        names.length > 0
          ? `Mangler pris for ${ingredientNameList(names)}, så tallet er et minstemål.`
          : "Bare noen av ingrediensene har pris ennå, så tallet er et minstemål.",
    };
  return names.length > 0
    ? { minimum: false, text: `Prisen er uten ${ingredientNameList(names)}.` }
    : null;
}

/** Forbeholdet når prisen ikke kunne rettes for det som ikke spises (issue #645). */
export function uncorrectedPriceText(names: readonly string[]): string {
  return `Vi vet ikke hvor mye av varen som er skall, stein eller lignende for ${ingredientNameList(names)}, så prisen kan være litt for lav.`;
}
