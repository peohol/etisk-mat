/* Visningsformatering av ingrediensmengder. Når porsjoner skaleres opp/ned kan det oppstå stygge
   desimaltall (f.eks. 166,6 g) som er upraktiske å veie og måle. Vi runder derfor visningstallet til
   et fast antall gjeldende siffer (significant figures), så det blir pent og håndterbart. */

/**
 * Runder `value` til `digits` gjeldende siffer. Eksempler (2 siffer): 166,6 → 170, 12,4 → 12,
 * 225 → 230, 0,0456 → 0,046. Verdien 0 og ikke-endelige tall returneres uendret.
 *
 * Vi flytter desimaltegnet via eksponent-notasjon i en streng (`9.95e1` → 99.5) før `Math.round`,
 * i stedet for `value.toPrecision`/`Math.round(value * f) / f`. Det gir to fordeler: «halvveis»-
 * tilfeller rundes forutsigbart oppover (9,95 → 10, ikke 9,9, fordi 9,95 lagres binært som
 * 9,9499…), og vi unngår flyttalls-støy som `1600.0000000000002`. Mengder i appen ligger i normalt
 * tallområde (g/ml), så `String(value)` gir aldri eksponentform her.
 */
export function roundToSignificantDigits(value: number, digits = 2): number {
  if (!Number.isFinite(value) || value === 0) return value;
  const magnitude = Math.floor(Math.log10(Math.abs(value)));
  const power = digits - 1 - magnitude;
  return Number(`${Math.round(Number(`${value}e${power}`))}e${-power}`);
}

/**
 * Formaterer en skalert mengde for visning: rundet til 2 gjeldende siffer og med norsk desimalkomma.
 */
export function fmtQty(value: number): string {
  return String(roundToSignificantDigits(value)).replace(".", ",");
}

/**
 * Formaterer et OMTRENTLIG næringstall (ADR 0059): rundet til 2 gjeldende siffer, norsk
 * desimalkomma, og med tilde-prefiks når tallet er estimert (fordi oppskriften har ingredienser
 * med uspesifisert/uoppløselig mengde der bakgrunnsberegningen bruker sjablongmengder).
 *
 *   formatNutritionValue(284.3, "kcal")            → "~ 280 kcal"
 *   formatNutritionValue(3.49, "g")                → "~ 3,5 g"
 *   formatNutritionValue(284.3, "kcal", false)     → "280 kcal"   (eksakt, ingen tilde)
 */
export function formatNutritionValue(value: number, unit: string, approximate = true): string {
  const number = fmtQty(value);
  return `${approximate ? "~ " : ""}${number} ${unit}`.trim();
}

/**
 * Standard forbehold som vises under et omtrentlig næringspanel (ADR 0059), når minst én
 * ingrediens har uspesifisert/uoppløselig mengde.
 */
export const APPROXIMATE_NUTRITION_DISCLAIMER =
  "Fordi oppskriften inneholder ingredienser med uspesifisert mengde, er tallene over grovt estimert.";

