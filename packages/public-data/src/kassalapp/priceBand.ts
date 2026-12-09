/**
 * Robust «typisk» kr/kg-bånd fra et sett sammenlignbare varepriser (ren funksjon, ingen nettverk).
 *
 * kr/kg varierer mellom merker/varer. For et ærlig, men ikke-villedende spenn trimmer vi grove
 * ytterpunkter (gourmet-glass, feiltreff som sneik seg forbi navnefilteret) i stedet for rå min–maks:
 * vi beholder verdier innenfor [anker/faktor, anker·faktor] og tar min/max av disse. Ankeret er
 * HOVEDTALLET (det kuraterte hverdagsproduktet) – «typisk» betyr dermed «varer i samme prisklasse som
 * den representative hverdagsvaren», så premium/spesial faller ut i stedet for å blåse opp spennet.
 * Hovedtallet tas alltid med i båndet. Økologisk/premium/barnemat filtreres bort FØR dette (i
 * innhentingen), så her handler det kun om å fjerne tallmessige ytterpunkter.
 */

export interface PriceBand {
  /** Nedre «typisk» kr/kg (trimmet). */
  low: number;
  /** Øvre «typisk» kr/kg (trimmet). */
  high: number;
  /** Antall varer som inngår i båndet (etter trimming). */
  sampleSize: number;
}

function median(sorted: number[]): number {
  const n = sorted.length;
  const mid = Math.floor(n / 2);
  return n % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface PriceBandOptions {
  /** Behold verdier innenfor [anker/faktor, anker·faktor]. Default 2,5 (0,4×–2,5× hovedtallet). */
  trimFactor?: number;
  /** Færre enn dette (etter trimming) → intet bånd (returnerer undefined). Default 2. */
  minSamples?: number;
}

/** Standard trimfaktor: verdier utenfor 0,4×–2,5× ankeret regnes som ytterpunkter. */
export const PRICE_BAND_TRIM_FACTOR = 2.5;
/** Standard minste antall varer for at et bånd skal vises. */
export const PRICE_BAND_MIN_SAMPLES = 2;

/** Grensene en verdi må ligge innenfor for å telle med i båndet rundt `anchor`. */
export function priceBandLimits(
  anchor: number,
  trimFactor: number = PRICE_BAND_TRIM_FACTOR,
): { lo: number; hi: number } {
  return { lo: anchor / trimFactor, hi: anchor * trimFactor };
}

/**
 * Beregner et trimmet kr/kg-bånd forankret i `central` (hovedtallet), som alltid inkluderes.
 * Returnerer `undefined` når grunnlaget er for tynt til å være meningsfullt (da vises kun hovedtallet,
 * uten spenn). Faller tilbake til medianen som anker hvis `central` ikke er gyldig.
 */
export function computePriceBand(
  values: readonly number[],
  central: number,
  options: PriceBandOptions = {},
): PriceBand | undefined {
  const trimFactor = options.trimFactor ?? PRICE_BAND_TRIM_FACTOR;
  const minSamples = options.minSamples ?? PRICE_BAND_MIN_SAMPLES;

  const clean = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (clean.length < minSamples) return undefined;

  const anchor = Number.isFinite(central) && central > 0 ? central : median(clean);
  const { lo, hi } = priceBandLimits(anchor, trimFactor);
  const kept = clean.filter((v) => v >= lo && v <= hi);
  if (kept.length < minSamples) return undefined;

  let low = kept[0]!;
  let high = kept[kept.length - 1]!;
  if (Number.isFinite(central) && central > 0) {
    low = Math.min(low, central);
    high = Math.max(high, central);
  }
  return { low: round2(low), high: round2(high), sampleSize: kept.length };
}
