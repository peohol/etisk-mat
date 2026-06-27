import { SMALL_VOLUME_ML_THRESHOLD } from "@etisk-mat/domain";

const VOLUME_UNITS = new Set(["ml", "ts", "ss"]);

/** Er enheten en volumenhet (ml/ts/ss)? */
export function isVolumeUnit(unit: string | undefined): boolean {
  return unit !== undefined && VOLUME_UNITS.has(unit);
}

/**
 * Skal en volumlinje på `baseMl` ml tilby enhets-veksling ml↔ts↔ss? Bare små volum (< 60 ml,
 * `SMALL_VOLUME_ML_THRESHOLD`) – store volum holder seg til ml, siden ts/ss blir upraktisk mange
 * (visjon-problem 5 / Fase 6, ADR 0119). `undefined`/ikke-volum ⇒ ingen veksling.
 */
export function canCycleSmallVolume(baseMl: number | undefined): boolean {
  return baseMl !== undefined && baseMl < SMALL_VOLUME_ML_THRESHOLD;
}

/**
 * Den EFFEKTIVE visningsenheten for en linje, gitt grunnenheten, linjens volum i ml (ved gjeldende
 * skala) og brukerens valgte enhet. Holder display og avrundings-bidrag (lineRatios) i synk.
 *
 *  - Ikke-volum (g/stk): grunnenheten uendret.
 *  - Lite volum (< 60 ml): brukerens valgte volumenhet, ellers grunnenheten.
 *  - Stort volum (≥ 60 ml): ALLTID `ml` – også for skje-authored linjer som skaleres over terskelen
 *    (f.eks. «1 ss» × 4 = 60 ml, ikke «4 ss»), så 60 ml-regelen ikke omgås (Codex P2).
 */
export function effectiveDisplayUnit(
  baseUnit: string | undefined,
  baseMl: number | undefined,
  selectedUnit: string | undefined,
): string | undefined {
  if (baseUnit === undefined) return undefined;
  if (!isVolumeUnit(baseUnit)) return baseUnit;
  if (canCycleSmallVolume(baseMl)) {
    return isVolumeUnit(selectedUnit) ? selectedUnit : baseUnit;
  }
  return "ml";
}
