/* Visningsformatering av ingrediensmengder. Når porsjoner skaleres opp/ned kan det oppstå stygge
   desimaltall (f.eks. 166,6 g) som er upraktiske å veie og måle. Vi runder derfor visningstallet til
   et fast antall gjeldende siffer (significant figures), så det blir pent og håndterbart. */

/**
 * Runder `value` til `digits` gjeldende siffer. Eksempler (2 siffer): 166,6 → 170, 12,4 → 12,
 * 225 → 230, 0,0456 → 0,046. Verdien 0 og ikke-endelige tall returneres uendret.
 *
 * Bruker `toPrecision` for å unngå flyttalls-støy (f.eks. `1600.0000000000002`) som en manuell
 * `Math.round(value * f) / f` kan gi når faktoren er en brøk.
 */
export function roundToSignificantDigits(value: number, digits = 2): number {
  if (!Number.isFinite(value) || value === 0) return value;
  return Number(value.toPrecision(digits));
}

/**
 * Formaterer en skalert mengde for visning: rundet til 2 gjeldende siffer og med norsk desimalkomma.
 */
export function fmtQty(value: number): string {
  return String(roundToSignificantDigits(value)).replace(".", ",");
}
