import { FORMULA_VERSIONS } from "./versions";

/**
 * Avskogings-/biodiversitetsrubrikk `deforestation-risk@0.1.0` – forslag, ADR 0044.
 *
 * DeDuCE (Singh & Persson 2026, Zenodo 18953516) slår fast hvilke RÅVARER som driver tropisk
 * avskoging. Vi har ikke et per-kg-fotavtrykk (datasettet gir absolutt attribusjon, ikke per tonn),
 * men den dokumenterte risiko-RANGERINGEN er robust. Denne rubrikken avbilder en råvares
 * avskogings-RISIKO til en direkte delskårverdi i `[0, 100]` (høyere = lavere risiko = bedre), som
 * `environment@1.0.0` sin «biodiversitet og avskoging»-delskår konsumerer.
 *
 * Dette er et tydelig merket RISIKOFLAGG, ikke et målt per-kg-tall. Verdiene er foreløpige og
 * kalibrerbare. Confidence på de importerte bevisene settes lavt.
 */

export type DeforestationRisk = "very_high" | "high" | "moderate" | "low" | "negligible";

/** Vedtatte (foreløpige) delskårverdier per risikonivå. Kalibreres i review (ADR 0044). */
const RISK_VALUE: Record<DeforestationRisk, number> = {
  very_high: 25, // DeDuCE topp-drivere: storfe, oljepalme, soya
  high: 40, // kakao, kaffe
  moderate: 55, // indirekte (animalsk med soyafôr) eller annen forhøyet risiko
  low: 80, // tempererte vekster (korn, raps, rotgrønnsaker, belgvekster i EU/Norge)
  negligible: 90,
};

const RISK_RATIONALE: Record<DeforestationRisk, string> = {
  very_high: "DeDuCE topp-avskogingsdriver (f.eks. soya/oljepalme/storfe)",
  high: "Forhøyet avskogingsrisiko (f.eks. kakao/kaffe)",
  moderate: "Moderat/indirekte risiko (f.eks. animalsk produkt med soyafôr)",
  low: "Lav risiko (temperert vekst; ikke en dokumentert avskogingsdriver)",
  negligible: "Ubetydelig avskogingsrisiko",
};

export interface DeforestationRiskResult {
  formulaVersion: string;
  /** Delskårverdi i `[0, 100]` (høyere = lavere risiko). */
  value: number;
  risk: DeforestationRisk;
  rationale: string;
}

/** Avbilder en råvares avskogingsrisiko til en biodiversitets-delskårverdi `[0, 100]`. Ren funksjon. */
export function mapDeforestationRisk(risk: DeforestationRisk): DeforestationRiskResult {
  return {
    formulaVersion: FORMULA_VERSIONS.deforestationRisk,
    value: RISK_VALUE[risk],
    risk,
    rationale: RISK_RATIONALE[risk],
  };
}
