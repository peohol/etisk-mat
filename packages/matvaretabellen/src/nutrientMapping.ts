import type { EvidenceValueUnit } from "@etisk-mat/domain";

/**
 * Eksplisitt mappingtabell mellom Matvaretabellen-felt/nutrient-id og våre kontrollerte
 * `EvidenceValueUnit`-verdier. Tabellen er bevisst liten og dekker bare enhetene domenet har for
 * næring (energi + gram-makroer). Den er kilden til sannhet for hvilke verdier testimporten henter.
 *
 * Merk:
 * - Energi hentes fra toppnivå: `calories` (kcal) og `energy` (kJ).
 * - `Mono+Di` ("Sukkerarter", mono-/disakkarider) brukes som vår `g_sugar` (totalt sukker), IKKE
 *   `Sukker` ("Sukker, tilsatt") som er tilsatt sukker.
 * - Alle gram-konstituenter har enhet `g` i Matvaretabellen; vi sjekker dette eksplisitt ved mapping.
 */

/** Hvor en verdi hentes i Matvaretabellen-råstrukturen. */
export type RawNutrientSource =
  | { readonly kind: "topLevel"; readonly field: "energy" | "calories" }
  | { readonly kind: "constituent"; readonly nutrientId: string };

export interface NutrientMappingEntry {
  /** Kilden i råstrukturen. */
  readonly source: RawNutrientSource;
  /** Forventet enhet i Matvaretabellen (defensiv sjekk ved mapping). */
  readonly matvaretabellenUnit: string;
  /** Vår kontrollerte enhet. */
  readonly valueUnit: EvidenceValueUnit;
  /** Norsk etikett brukt i claim/notater. */
  readonly label: string;
}

export const NUTRIENT_MAPPING: readonly NutrientMappingEntry[] = [
  { source: { kind: "topLevel", field: "calories" }, matvaretabellenUnit: "kcal", valueUnit: "kcal", label: "Energi (kcal)" },
  { source: { kind: "topLevel", field: "energy" }, matvaretabellenUnit: "kJ", valueUnit: "kJ", label: "Energi (kJ)" },
  { source: { kind: "constituent", nutrientId: "Protein" }, matvaretabellenUnit: "g", valueUnit: "g_protein", label: "Protein" },
  { source: { kind: "constituent", nutrientId: "Fett" }, matvaretabellenUnit: "g", valueUnit: "g_fat", label: "Fett" },
  { source: { kind: "constituent", nutrientId: "Karbo" }, matvaretabellenUnit: "g", valueUnit: "g_carbohydrate", label: "Karbohydrat" },
  { source: { kind: "constituent", nutrientId: "Fiber" }, matvaretabellenUnit: "g", valueUnit: "g_fiber", label: "Kostfiber" },
  { source: { kind: "constituent", nutrientId: "Mono+Di" }, matvaretabellenUnit: "g", valueUnit: "g_sugar", label: "Sukkerarter (mono- og disakkarider)" },
  { source: { kind: "constituent", nutrientId: "Mettet" }, matvaretabellenUnit: "g", valueUnit: "g_saturated_fat", label: "Mettede fettsyrer" },
  { source: { kind: "constituent", nutrientId: "NaCl" }, matvaretabellenUnit: "g", valueUnit: "g_salt", label: "Salt (NaCl)" },
];

/** Konstituent-nutrientId-ene snapshotet henter ut (utledet av mappingtabellen). */
export const MAPPED_CONSTITUENT_IDS: readonly string[] = NUTRIENT_MAPPING.flatMap((e) =>
  e.source.kind === "constituent" ? [e.source.nutrientId] : [],
);

/** Alle `EvidenceValueUnit`-ene testimporten produserer. */
export const MAPPED_VALUE_UNITS: readonly EvidenceValueUnit[] = NUTRIENT_MAPPING.map((e) => e.valueUnit);

/** Fysisk enhet for `value` (brukes i claim-tekst): kcal/kJ for energi, ellers gram. */
export function physicalUnitLabel(unit: EvidenceValueUnit): string {
  if (unit === "kcal") return "kcal";
  if (unit === "kJ") return "kJ";
  return "g";
}

/** Fritekst-enhet for `AttributeProvenance.valueUnit`, alltid per 100 g. */
export function attributeUnitText(unit: EvidenceValueUnit): string {
  return `${physicalUnitLabel(unit)}/100 g`;
}
