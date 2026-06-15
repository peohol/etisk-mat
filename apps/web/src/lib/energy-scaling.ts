/* Skalering av ingredienslisten etter et ønsket energiinnhold (kcal) per porsjon.

   Energi (kcal) skalerer lineært med ingrediensmengdene: ganger vi alle mengder med en faktor f,
   ganges også totalenergien – og dermed kcal per porsjon – med f. For å treffe et mål på `T`
   kcal/porsjon når oppskriften naturlig gir `base` kcal/porsjon, bruker vi derfor faktoren `T / base`.
   Denne faktoren kombineres med den vanlige porsjonsskaleringen i visningen. */

/**
 * Skalafaktor for ingrediensmengdene som trengs for å treffe `targetKcalPerServing` kcal per porsjon,
 * gitt oppskriftens naturlige `baseKcalPerServing`.
 *
 * Returnerer `1` (ingen endring) når målet ikke er satt (`null`), når grunnlaget mangler (`null`),
 * eller når et av tallene ikke er et gyldig, positivt tall. Da beholdes oppskriftens egen energi.
 */
export function energyScaleFactor(
  targetKcalPerServing: number | null,
  baseKcalPerServing: number | null,
): number {
  if (targetKcalPerServing === null || baseKcalPerServing === null) return 1;
  if (!Number.isFinite(targetKcalPerServing) || targetKcalPerServing <= 0) return 1;
  if (!Number.isFinite(baseKcalPerServing) || baseKcalPerServing <= 0) return 1;
  return targetKcalPerServing / baseKcalPerServing;
}
