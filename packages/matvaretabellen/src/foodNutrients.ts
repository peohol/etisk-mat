import type { EvidenceValueUnit } from "@etisk-mat/domain";
import type { ApiFood } from "./api";
import { NUTRIENT_MAPPING, OPTIONAL_NUTRIENT_MAPPING } from "./nutrientMapping";
import type { NutrientValue } from "./nutritionTable";

/** Hovedtallene som trengs for å vurdere om en matvare passer en ingrediens. */
const HEADLINE_UNITS = new Set<EvidenceValueUnit>([
  "kcal",
  "g_protein",
  "g_fat",
  "g_saturated_fat",
  "g_carbohydrate",
  "g_total_sugar",
  "g_added_sugar",
  "g_fiber",
  "g_salt",
]);

const HEADLINE_MAPPING = [...NUTRIENT_MAPPING, ...OPTIONAL_NUTRIENT_MAPPING].filter((entry) =>
  HEADLINE_UNITS.has(entry.valueUnit),
);

/** Hovedtallene blant verdiene lest ut av en rad. `null` når kilden ikke oppgir tallet; aldri 0. */
export function headlineOf(values: readonly NutrientValue[]): Record<string, number | null> {
  const byUnit = new Map(values.map((item) => [item.valueUnit, item.quantity]));
  return Object.fromEntries(
    HEADLINE_MAPPING.map(({ valueUnit }) => [valueUnit, byUnit.get(valueUnit) ?? null]),
  );
}

/**
 * Hovedtallene per 100 g for en matvare i katalogen, med samme kildefelt og enhetsnavn som
 * næringsbevisene. `null` når kilden ikke oppgir tallet eller bruker en uventet enhet; aldri 0.
 */
export function headlineNutrients(food: ApiFood): Record<string, number | null> {
  return Object.fromEntries(
    HEADLINE_MAPPING.map(({ source, matvaretabellenUnit, valueUnit }) => {
      const measured =
        source.kind === "topLevel"
          ? food[source.field]
          : food.constituents.find((item) => item.nutrientId === source.nutrientId);
      const value = measured?.unit === matvaretabellenUnit ? measured.quantity : undefined;
      return [valueUnit, value ?? null];
    }),
  );
}
