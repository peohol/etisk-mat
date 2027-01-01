import {
  ADDED_SUGAR_PENALTY_PER_G,
  ENERGY_DENSITY_FREE_KCAL,
  FIBER_PER_100G_HIGH,
  FIBER_PER_100KCAL_HIGH,
  MICRONUTRIENT_REFERENCE_PER_100KCAL,
  PROTEIN_PER_100KCAL_HIGH,
  SALT_PENALTY_PER_G,
  SALT_SERVING_PENALTY_PER_G,
  SATFAT_PENALTY_PER_G,
} from "./healthV2";
import { FORMULA_VERSIONS } from "./versions";

/**
 * Kalibrerings-PROVENANS for helseskåren `health@1.2.1` (ADR 0101) – den eksplisitte, strukturerte
 * koblingen «terskel i formelen → kilden den er forankret i».
 *
 * Bakgrunn: `health@1.2.1` kalibrerte de foreløpige tersklene mot etablerte, kildebelagte referanser
 * (EU-ernæringspåstander, FSA-trafikklys, WCRF, Helsedirektoratet/NNR 2023). Til nå har den koblingen
 * bare ligget som PROSA i kodekommentarer og docs/scoring/health-1.2.1.md – ingenting bandt formelen
 * til kildene maskinlesbart, og ingenting hindret at dokumentasjonen drev fra koden. Dette datasettet
 * gjør koblingen STRUKTURERT, kildebelagt og DRIFT-SIKKER:
 *
 *  - Hvert anker peker på den LEVENDE terskelkonstanten i `healthV2.ts` (`liveKey`), og en test
 *    (`healthCalibrationProvenance.test.ts`) feiler hvis dokumentert `threshold` ≠ kodens verdi.
 *  - Helsedir-/NNR-forankrede ankre bærer en `sourceRecordId` som finnes i kilderegisteret
 *    (`@etisk-mat/sources`) – samme id som det committede Helsedir-metodikk-snapshotet
 *    (`@etisk-mat/public-data`, ADR 0077) dokumenterer. Slik er helse-kalibreringen sporbar helt ned
 *    til de normative Helsedir-dokumentene, uten en tung pakkeavhengighet (koblingen går via id-en).
 *
 * Dette er DETERMINISTISK metadata (CLAUDE.md-prinsipp 9): det ENDRER INGEN skårverdi og innfører
 * INGEN nye vekter. Det er en provenans-/forklarbarhetsmodell over en formel som allerede finnes.
 * Mappingen «vekt kostråd direkte inn i en ny skårkomponent» (som ville flytte publiserte skår) er
 * fortsatt et eget, versjonert modellsteg (ADR 0077) og gjøres bevisst IKKE her.
 */

export const HEALTH_CALIBRATION_PROVENANCE_VERSION = "health-calibration-provenance@1.0.1";

/** Formelversjonen denne provenansen gjelder (holdes i takt med den aktive helse-formelen). */
export const HEALTH_CALIBRATION_FORMULA_VERSION = FORMULA_VERSIONS.healthV2;

/**
 * De LEVENDE terskelkonstantene fra `healthV2.ts`, samlet ett sted. Datasettet under dokumenterer
 * samme tall (for lesbarhet/intensjon); drift-testen sammenligner de to, så de kan aldri sprike.
 */
export const HEALTH_CALIBRATION_LIVE = {
  fiberPer100gHigh: FIBER_PER_100G_HIGH,
  fiberPer100kcalHigh: FIBER_PER_100KCAL_HIGH,
  proteinPer100kcalHigh: PROTEIN_PER_100KCAL_HIGH,
  energyDensityFreeKcal: ENERGY_DENSITY_FREE_KCAL,
  saltPenaltyPerG: SALT_PENALTY_PER_G,
  satFatPenaltyPerG: SATFAT_PENALTY_PER_G,
  addedSugarPenaltyPerG: ADDED_SUGAR_PENALTY_PER_G,
  saltServingPenaltyPerG: SALT_SERVING_PENALTY_PER_G,
} as const;

export type CalibrationLiveKey = keyof typeof HEALTH_CALIBRATION_LIVE;

export interface CalibrationAnchor {
  /** Hvilken levende terskelkonstant ankeret gjelder. */
  readonly liveKey: CalibrationLiveKey;
  /** Norsk navn på formelkomponenten ankeret kalibrerer. */
  readonly component: string;
  /** Dokumentert terskelverdi (MÅ være lik den levende konstanten – håndheves av drift-testen). */
  readonly threshold: number;
  /** Lesbar enhet/forklaring av tallet. */
  readonly unit: string;
  /** Hva terskelen er forankret i (kort norsk). */
  readonly basis: string;
  /** Kort kildeetikett for visning. */
  readonly sourceLabel: string;
  /** Kilderegister-id (`@etisk-mat/sources`) når kilden er i registeret (Helsedir/NNR). */
  readonly sourceRecordId?: string;
  /** Ekstern referanse når kilden ikke er en egen post i registeret (EU/FSA/WCRF). */
  readonly externalReference?: string;
}

/**
 * Ankrene fra «Referanseankre»-tabellen i docs/scoring/health-1.2.1.md, nå som strukturerte data.
 * Rekkefølgen følger delskårene A (gunstig) → B (belastning).
 */
export const HEALTH_CALIBRATION_ANCHORS: readonly CalibrationAnchor[] = [
  {
    liveKey: "fiberPer100gHigh",
    component: "Fiber per 100 g (full delpoeng)",
    threshold: 6,
    unit: "g/100 g",
    basis: "EU «høyt fiberinnhold» (≥ 6 g/100 g)",
    sourceLabel: "EU-ernæringspåstander, Forordning (EF) 1924/2006",
    externalReference: "Forordning (EF) 1924/2006 (ernærings- og helsepåstander)",
  },
  {
    liveKey: "fiberPer100kcalHigh",
    component: "Fiber per 100 kcal (full delpoeng)",
    threshold: 3,
    unit: "g/100 kcal",
    basis: "EU «høyt fiberinnhold», alternativ energibasis (≥ 3 g/100 kcal)",
    sourceLabel: "EU-ernæringspåstander, Forordning (EF) 1924/2006",
    externalReference: "Forordning (EF) 1924/2006 (ernærings- og helsepåstander)",
  },
  {
    liveKey: "proteinPer100kcalHigh",
    component: "Protein per 100 kcal (full delpoeng)",
    threshold: 5,
    unit: "g/100 kcal (= 20 E%)",
    basis: "EU «høyt proteininnhold» (20 E%)",
    sourceLabel: "EU-ernæringspåstander, Forordning (EF) 1924/2006",
    externalReference: "Forordning (EF) 1924/2006 (ernærings- og helsepåstander)",
  },
  {
    liveKey: "energyDensityFreeKcal",
    component: "Energitetthet «fri» under",
    threshold: 125,
    unit: "kcal/100 g",
    basis: "WCRF lav energitetthet (< 125 kcal/100 g)",
    sourceLabel: "World Cancer Research Fund (WCRF) – energitetthetsbånd",
    externalReference: "WCRF/AICR Continuous Update Project (energitetthet)",
  },
  {
    liveKey: "saltPenaltyPerG",
    component: "Salt-trekk per g (per 100 g)",
    threshold: 30,
    unit: "trekkpoeng per g",
    basis: "FSA-trafikklys rødt ved ≥ 1,5 g salt/100 g (~45 trekk)",
    sourceLabel: "FSA front-of-pack-trafikklys (salt)",
    externalReference: "UK FSA front-of-pack nutrition labelling (traffic lights)",
  },
  {
    liveKey: "satFatPenaltyPerG",
    component: "Mettet fett-trekk per g (per 100 g)",
    threshold: 10,
    unit: "trekkpoeng per g",
    basis: "FSA-trafikklys rødt ved ≥ 5 g mettet fett/100 g (50 trekk)",
    sourceLabel: "FSA front-of-pack-trafikklys (mettet fett)",
    externalReference: "UK FSA front-of-pack nutrition labelling (traffic lights)",
  },
  {
    liveKey: "addedSugarPenaltyPerG",
    component: "Tilsatt sukker-trekk per g (per 100 g)",
    threshold: 4,
    unit: "trekkpoeng per g",
    basis: "FSA-trafikklys rødt ved ≥ 22,5 g sukker/100 g (mot taket)",
    sourceLabel: "FSA front-of-pack-trafikklys (sukker)",
    externalReference: "UK FSA front-of-pack nutrition labelling (traffic lights)",
  },
  {
    liveKey: "saltServingPenaltyPerG",
    component: "Salt per porsjon-trekk per g (oppskrift)",
    threshold: 30,
    unit: "trekkpoeng per g",
    // Trekket ble satt ut fra 5 g per dag. Rådet er høyst 5,75 g (#846). Om trekket skal endres, er et metodevalg.
    basis:
      "Satt ut fra 5 g salt/dag → ~1,7 g/måltid (~51 trekk). Helsedirektoratets råd er høyst 5,75 g/dag, " +
      "så trekket er litt strengere enn rådet",
    sourceLabel: "Helsedirektoratet – kostråd (salt høyst 5,75 g/dag)",
    sourceRecordId: "src-helsedir-kostrad",
  },
];

/**
 * Mikronæringsreferansene (per 100 kcal) er ikke ett skalartall, men en hel tabell
 * ({@link MICRONUTRIENT_REFERENCE_PER_100KCAL}) grovt utledet av NNR 2023 / Helsedirektoratets
 * anbefalte daglige inntak (RI/20). Den får et eget, kvalitativt provenansanker.
 */
export interface MicronutrientCalibrationProvenance {
  readonly component: string;
  readonly basis: string;
  readonly nutrientCount: number;
  readonly sourceLabel: string;
  readonly sourceRecordIds: readonly string[];
}

export const HEALTH_MICRONUTRIENT_CALIBRATION: MicronutrientCalibrationProvenance = {
  component: "Mikronæringsreferanser (per 100 kcal)",
  basis:
    "Referansetetthet per 100 kcal grovt utledet av anbefalt daglig inntak (RI/20) – FORELØPIG, " +
    "bør kalibreres mot faktiske referanseverdier (ADR 0100).",
  nutrientCount: Object.keys(MICRONUTRIENT_REFERENCE_PER_100KCAL).length,
  sourceLabel: "Helsedirektoratet / Nordic Nutrition Recommendations 2023 (referanseverdier)",
  sourceRecordIds: ["src-helsedir-referanseverdier", "src-nnr-2023"],
};

/** Alle kilderegister-id-er kalibrerings-provenansen viser til (for validering/visning). */
export function calibrationSourceRecordIds(): string[] {
  const ids = new Set<string>();
  for (const anchor of HEALTH_CALIBRATION_ANCHORS) {
    if (anchor.sourceRecordId !== undefined) ids.add(anchor.sourceRecordId);
  }
  for (const id of HEALTH_MICRONUTRIENT_CALIBRATION.sourceRecordIds) ids.add(id);
  return [...ids];
}

/** Ankrene som er forankret i Helsedirektoratet/NNR (sporbare til Helsedir-metodikk-snapshotet). */
export function helsedirAnchoredCalibration(): CalibrationAnchor[] {
  return HEALTH_CALIBRATION_ANCHORS.filter(
    (a) =>
      a.sourceRecordId === "src-helsedir-kostrad" ||
      a.sourceRecordId === "src-helsedir-referanseverdier",
  );
}
