import { SMALL_VOLUME_ML_THRESHOLD } from "@etisk-mat/domain";

/**
 * Skal en volumlinje på `baseMl` ml tilby enhets-veksling ml↔ts↔ss? Bare små volum (< 60 ml,
 * `SMALL_VOLUME_ML_THRESHOLD`) – store volum holder seg til ml, siden ts/ss blir upraktisk mange
 * (visjon-problem 5 / Fase 6, ADR 0119). `undefined`/ikke-volum ⇒ ingen veksling.
 */
export function canCycleSmallVolume(baseMl: number | undefined): boolean {
  return baseMl !== undefined && baseMl < SMALL_VOLUME_ML_THRESHOLD;
}
