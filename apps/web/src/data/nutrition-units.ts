/** Rekkefølgen på næringsradene for en ingrediens: energi → makroer → mikronæring (ADR 0100). */
const EVIDENCE_UNIT_ORDER: readonly string[] = [
  "kcal",
  "kJ",
  "g_protein",
  "g_fat",
  "g_saturated_fat",
  "g_carbohydrate",
  "g_total_sugar",
  "g_added_sugar",
  "g_fiber",
  "g_salt",
  "mg_iron",
  "mg_zinc",
  "mg_calcium",
  "mg_magnesium",
  "mg_potassium",
  "µg_folate",
  "µg_b12",
  "µg_vitamin_d",
  "mg_vitamin_c",
  "mg_vitamin_e",
  "µg_vitamin_a_re",
  "µg_iodine",
  "µg_selenium",
  // Disse vises bare når enheten som erstatter dem, mangler (REPLACED_BY).
  "g_sugar",
  "µg_vitamin_a_rae",
];

/**
 * Enheter som vises av en annen når begge finnes: gammelt felt for sukker (ADR 0100), og vitamin A i RAE, som bare
 * brukes i helseskåren. Anbefalt inntak er i RE (#846).
 */
const REPLACED_BY: Readonly<Record<string, string>> = {
  g_sugar: "g_total_sugar",
  µg_vitamin_a_rae: "µg_vitamin_a_re",
};

/** Radene uten dem som sier det samme som en annen rad. */
export function withoutRedundantUnits<T extends { valueUnit: string }>(rows: T[]): T[] {
  const units = new Set(rows.map((row) => row.valueUnit));
  return rows.filter(({ valueUnit }) => !units.has(REPLACED_BY[valueUnit] ?? ""));
}

/** Plassen til en enhet i {@link EVIDENCE_UNIT_ORDER}. Ukjente enheter havner sist. */
export function unitOrder(unit: string): number {
  const index = EVIDENCE_UNIT_ORDER.indexOf(unit);
  return index === -1 ? EVIDENCE_UNIT_ORDER.length : index;
}
