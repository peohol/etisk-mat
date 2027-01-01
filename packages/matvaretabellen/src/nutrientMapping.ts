import type { EvidenceValueUnit } from "@etisk-mat/domain";
import { VITAMIN_A_RE_ID, VITAMIN_A_RE_UNIT } from "./vitaminARe";

/**
 * Eksplisitt mappingtabell mellom Matvaretabellen-felt/nutrient-id og våre kontrollerte
 * `EvidenceValueUnit`-verdier. Tabellen er bevisst liten og dekker bare enhetene domenet har for
 * næring (energi + gram-makroer). Den er kilden til sannhet for hvilke verdier testimporten henter.
 *
 * Merk:
 * - Energi hentes fra toppnivå: `calories` (kcal) og `energy` (kJ).
 * - `Mono+Di` ("Sukkerarter", mono-/disakkarider) er TOTALT sukker. Den mappes nå til BÅDE
 *   `g_total_sugar` (ny kanonisk enhet, ADR 0100) og `g_sugar` (LEGACY-alias, beholdt
 *   bakoverkompatibelt for eksisterende import/visning). Begge bærer samme verdi; nye formler
 *   (`health@1.2.0`) leser `g_total_sugar`.
 * - TILSATT sukker (`Sukker`, "Sukker, tilsatt" → `g_added_sugar`) er IKKE det samme som totalt
 *   sukker og mappes IKKE her: test-snapshotet bærer ikke konstituenten, så vi lar `g_added_sugar`
 *   mangle og lar scoring håndtere det med caveat/lavere confidence (aldri anta tilsatt = totalt).
 * - Mikronæringsstoffer: test-snapshotet bærer foreløpig bare makroene under, ikke mikronæringsstoffer.
 *   Den planlagte nutrientId→enhet-mappingen er dokumentert i `OPTIONAL_MICRONUTRIENT_MAPPING` (ikke
 *   koblet inn i den kontrollerte importen ennå – se ADR 0100).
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
  {
    source: { kind: "topLevel", field: "calories" },
    matvaretabellenUnit: "kcal",
    valueUnit: "kcal",
    label: "Energi (kcal)",
  },
  {
    source: { kind: "topLevel", field: "energy" },
    matvaretabellenUnit: "kJ",
    valueUnit: "kJ",
    label: "Energi (kJ)",
  },
  {
    source: { kind: "constituent", nutrientId: "Protein" },
    matvaretabellenUnit: "g",
    valueUnit: "g_protein",
    label: "Protein",
  },
  {
    source: { kind: "constituent", nutrientId: "Fett" },
    matvaretabellenUnit: "g",
    valueUnit: "g_fat",
    label: "Fett",
  },
  {
    source: { kind: "constituent", nutrientId: "Karbo" },
    matvaretabellenUnit: "g",
    valueUnit: "g_carbohydrate",
    label: "Karbohydrat",
  },
  {
    source: { kind: "constituent", nutrientId: "Fiber" },
    matvaretabellenUnit: "g",
    valueUnit: "g_fiber",
    label: "Kostfiber",
  },
  // Totalt sukker fra `Mono+Di` mappes til BÅDE den kanoniske `g_total_sugar` (ADR 0100) og
  // legacy-aliaset `g_sugar` (bakoverkompatibelt). Samme kildeverdi; ny formel leser `g_total_sugar`.
  {
    source: { kind: "constituent", nutrientId: "Mono+Di" },
    matvaretabellenUnit: "g",
    valueUnit: "g_total_sugar",
    label: "Sukkerarter, totalt (mono- og disakkarider)",
  },
  {
    source: { kind: "constituent", nutrientId: "Mono+Di" },
    matvaretabellenUnit: "g",
    valueUnit: "g_sugar",
    label: "Sukkerarter (mono- og disakkarider) – legacy",
  },
  {
    source: { kind: "constituent", nutrientId: "Mettet" },
    matvaretabellenUnit: "g",
    valueUnit: "g_saturated_fat",
    label: "Mettede fettsyrer",
  },
  {
    source: { kind: "constituent", nutrientId: "NaCl" },
    matvaretabellenUnit: "g",
    valueUnit: "g_salt",
    label: "Salt (NaCl)",
  },
];

/**
 * AKTIV, men VALGFRI mapping for tilsatt sukker + mikronæringsstoffer (ADR 0100). I motsetning til
 * `NUTRIENT_MAPPING` (makroer, alltid påkrevd) emiteres disse KUN når matvaren faktisk har
 * konstituenten med en tallverdi – de varierer mellom matvarer (f.eks. mangler enkelte B12/D/C/jod).
 * Manglende verdi antas ALDRI å være 0; den utelates, og `health@1.2.0` håndterer fraværet med lavere
 * confidence. nutrientId-ene og enhetene er verifisert mot Matvaretabellens `foods`-API:
 *   - Tilsatt sukker: `Sukker` (g) – IKKE `Mono+Di` (totalt sukker).
 *   - Vitamin A hentes både som RAE (helseskåren) og RE (enheten i anbefalt inntak, #846), vitamin E som mg α-tokoferol-ekvivalenter (mg-ATE).
 */
export const OPTIONAL_NUTRIENT_MAPPING: readonly NutrientMappingEntry[] = [
  {
    source: { kind: "constituent", nutrientId: "Sukker" },
    matvaretabellenUnit: "g",
    valueUnit: "g_added_sugar",
    label: "Tilsatt sukker",
  },
  {
    source: { kind: "constituent", nutrientId: "Fe" },
    matvaretabellenUnit: "mg",
    valueUnit: "mg_iron",
    label: "Jern",
  },
  {
    source: { kind: "constituent", nutrientId: "Zn" },
    matvaretabellenUnit: "mg",
    valueUnit: "mg_zinc",
    label: "Sink",
  },
  {
    source: { kind: "constituent", nutrientId: "Ca" },
    matvaretabellenUnit: "mg",
    valueUnit: "mg_calcium",
    label: "Kalsium",
  },
  {
    source: { kind: "constituent", nutrientId: "Mg" },
    matvaretabellenUnit: "mg",
    valueUnit: "mg_magnesium",
    label: "Magnesium",
  },
  {
    source: { kind: "constituent", nutrientId: "K" },
    matvaretabellenUnit: "mg",
    valueUnit: "mg_potassium",
    label: "Kalium",
  },
  {
    source: { kind: "constituent", nutrientId: "Folat" },
    matvaretabellenUnit: "µg",
    valueUnit: "µg_folate",
    label: "Folat",
  },
  {
    source: { kind: "constituent", nutrientId: "Vit B12" },
    matvaretabellenUnit: "µg",
    valueUnit: "µg_b12",
    label: "Vitamin B12",
  },
  {
    source: { kind: "constituent", nutrientId: "Vit D" },
    matvaretabellenUnit: "µg",
    valueUnit: "µg_vitamin_d",
    label: "Vitamin D",
  },
  {
    source: { kind: "constituent", nutrientId: "Vit C" },
    matvaretabellenUnit: "mg",
    valueUnit: "mg_vitamin_c",
    label: "Vitamin C",
  },
  {
    source: { kind: "constituent", nutrientId: "Vit E" },
    matvaretabellenUnit: "mg-ATE",
    valueUnit: "mg_vitamin_e",
    label: "Vitamin E",
  },
  {
    source: { kind: "constituent", nutrientId: "Vit A" },
    matvaretabellenUnit: "RAE",
    valueUnit: "µg_vitamin_a_rae",
    label: "Vitamin A (RAE)",
  },
  {
    source: { kind: "constituent", nutrientId: VITAMIN_A_RE_ID },
    matvaretabellenUnit: VITAMIN_A_RE_UNIT,
    valueUnit: "µg_vitamin_a_re",
    label: "Vitamin A (RE)",
  },
  {
    source: { kind: "constituent", nutrientId: "I" },
    matvaretabellenUnit: "µg",
    valueUnit: "µg_iodine",
    label: "Jod",
  },
  {
    source: { kind: "constituent", nutrientId: "Se" },
    matvaretabellenUnit: "µg",
    valueUnit: "µg_selenium",
    label: "Selen",
  },
];

/** Bakoverkompatibelt alias (tidligere navn). Mikronæring + tilsatt sukker. */
export const OPTIONAL_MICRONUTRIENT_MAPPING = OPTIONAL_NUTRIENT_MAPPING;

/**
 * Påkrevde konstituent-nutrientId-er (makroer) snapshotet ALLTID henter ut. De-dupliseres (Codex P2):
 * `Mono+Di` mappes til to enheter (`g_total_sugar` + `g_sugar`), men den RÅ konstituenten skal bare
 * hentes/hashes/telles ÉN gang (`buildSnapshot`/`acquireFood` itererer denne lista).
 */
export const MAPPED_CONSTITUENT_IDS: readonly string[] = [
  ...new Set(
    NUTRIENT_MAPPING.flatMap((e) => (e.source.kind === "constituent" ? [e.source.nutrientId] : [])),
  ),
];

/** Alias for tydelighet: de PÅKREVDE konstituentene. */
export const REQUIRED_CONSTITUENT_IDS = MAPPED_CONSTITUENT_IDS;

/** VALGFRIE konstituent-nutrientId-er (tilsatt sukker + mikronæring), de-dupliserte. */
export const OPTIONAL_CONSTITUENT_IDS: readonly string[] = [
  ...new Set(
    OPTIONAL_NUTRIENT_MAPPING.flatMap((e) =>
      e.source.kind === "constituent" ? [e.source.nutrientId] : [],
    ),
  ),
];

/** Påkrevde `EvidenceValueUnit`-er (makroer) – produseres for HVER ingrediens. */
export const MAPPED_VALUE_UNITS: readonly EvidenceValueUnit[] = NUTRIENT_MAPPING.map(
  (e) => e.valueUnit,
);

/** Valgfrie `EvidenceValueUnit`-er (tilsatt sukker + mikronæring) – produseres når kilden har dem. */
export const OPTIONAL_VALUE_UNITS: readonly EvidenceValueUnit[] = OPTIONAL_NUTRIENT_MAPPING.map(
  (e) => e.valueUnit,
);

/** Alle `EvidenceValueUnit`-er testimporten kan produsere (påkrevde + valgfrie). */
export const ALL_VALUE_UNITS: readonly EvidenceValueUnit[] = [
  ...MAPPED_VALUE_UNITS,
  ...OPTIONAL_VALUE_UNITS,
];

/** Fysisk enhet for `value` (brukes i claim-tekst): kcal/kJ, mg/µg for mikronæring, ellers gram. */
export function physicalUnitLabel(unit: EvidenceValueUnit): string {
  if (unit === "kcal") return "kcal";
  if (unit === "kJ") return "kJ";
  if (unit.startsWith("mg_")) return "mg";
  if (unit.startsWith("µg_")) return "µg";
  return "g";
}

/** Fritekst-enhet for `AttributeProvenance.valueUnit`, alltid per 100 g. */
export function attributeUnitText(unit: EvidenceValueUnit): string {
  return `${physicalUnitLabel(unit)}/100 g`;
}
