import type { StudyUnit } from "./basis";

export type ReferenceUnit = Exclude<StudyUnit, "biodiversity_risk">;

/**
 * Verdens gjennomsnittlige kosthold per person og dag, delen som har tall i Poore & Nemecek (2018). Regnet ut av Kunnskap
 * (docs/scoring/miljorevisjon/kunnskap.json, `proposedScale`).
 */
export const WORLD_DIET: {
  kcal: number;
  grams: number;
  burden: Record<ReferenceUnit, number>;
} = {
  kcal: 2260,
  grams: 1402,
  burden: {
    kg_co2e: 4.9,
    m2_land: 10.69,
    l_water_scarcity: 28049,
    g_so2e: 32.66,
    g_po4e: 25.08,
    ctue_ecotox: 56.2,
  },
};
