import type { EvidenceValueUnit } from "@etisk-mat/domain";
import { NUTRIENT_MAPPING, OPTIONAL_NUTRIENT_MAPPING } from "../nutrientMapping";
import type { NutrientValue, NutritionTable } from "../nutritionTable";
import type { RawFood } from "../rawSchema";

/**
 * USDA FoodData Central som reserve for næring når Matvaretabellen mangler matvaren (#941). Bare
 * utgaven SR Legacy brukes: laboratoriebaserte tall for vanlige matvarer, avsluttet i 2018, så tallene
 * endrer seg ikke. Vektene ligger for seg (`usdaWeights.ts`, ADR 20261231-d6v7). Spiselig andel hentes ikke herfra.
 */
export const USDA_SOURCE_RECORD_ID = "src-usda-fooddata-central";
export const USDA_TITLE = "USDA FoodData Central";

/** kcal og kJ ligger på toppnivå i rådataen, som for Matvaretabellen. */
export const USDA_ENERGY_IDS = { calories: "1008", energy: "1062" } as const;

/** Næringsstoffene vi henter, med enheten USDA oppgir dem i («nutrient.csv»). */
export const USDA_NUTRIENT_UNITS = {
  "1008": "kcal", // Energi
  "1062": "kJ", // Energi
  "1003": "g", // Protein
  "1004": "g", // Fett
  "1005": "g", // Karbohydrat «by difference», med fiber
  "1079": "g", // Kostfiber
  "2000": "g", // Sukkerarter, totalt
  "1258": "g", // Mettede fettsyrer
  "1093": "mg", // Natrium
  "1235": "g", // Tilsatt sukker
  "1089": "mg", // Jern
  "1095": "mg", // Sink
  "1087": "mg", // Kalsium
  "1090": "mg", // Magnesium
  "1092": "mg", // Kalium
  "1177": "µg", // Folat, totalt
  "1178": "µg", // Vitamin B12
  "1114": "µg", // Vitamin D (D2 + D3)
  "1162": "mg", // Vitamin C
  "1109": "mg", // Vitamin E (alfa-tokoferol)
  "1106": "µg", // Vitamin A (RAE)
  "1100": "µg", // Jod
  "1103": "µg", // Selen
} as const;
export type UsdaNutrientId = keyof typeof USDA_NUTRIENT_UNITS;

/** EUs regel for næringsdeklarasjon: salt = natrium × 2,5. Matvaretabellen bruker den samme. */
const SALT_PER_SODIUM = 2.5;

interface UsdaRule {
  /** Tallene i USDA-raden verdien bygger på. */
  readonly ids: readonly UsdaNutrientId[];
  /** Omregningen når verdien ikke står rett i raden, med forklaringen leseren og kontrolløren ser. */
  readonly convert?: { from: (...amounts: number[]) => number; text: string };
}

const direct = (id: UsdaNutrientId): UsdaRule => ({ ids: [id] });

const USDA_RULES: Partial<Record<EvidenceValueUnit, UsdaRule>> = {
  kcal: direct("1008"),
  kJ: direct("1062"),
  g_protein: direct("1003"),
  g_fat: direct("1004"),
  // Matvaretabellen regner karbohydrat uten fiber. USDAs tall er med fiber.
  g_carbohydrate: {
    ids: ["1005", "1079"],
    convert: {
      from: (withFiber = 0, fiber = 0) => Math.max(0, withFiber - fiber),
      text: "karbohydrat med fiber minus fiber",
    },
  },
  g_fiber: direct("1079"),
  g_total_sugar: direct("2000"),
  g_sugar: direct("2000"),
  g_saturated_fat: direct("1258"),
  g_salt: {
    ids: ["1093"],
    convert: {
      from: (sodiumMg = 0) => (sodiumMg / 1000) * SALT_PER_SODIUM,
      text: "natrium × 2,5",
    },
  },
  g_added_sugar: direct("1235"),
  mg_iron: direct("1089"),
  mg_zinc: direct("1095"),
  mg_calcium: direct("1087"),
  mg_magnesium: direct("1090"),
  mg_potassium: direct("1092"),
  µg_folate: direct("1177"),
  µg_b12: direct("1178"),
  µg_vitamin_d: direct("1114"),
  mg_vitamin_c: direct("1162"),
  mg_vitamin_e: direct("1109"),
  µg_vitamin_a_rae: direct("1106"),
  µg_iodine: direct("1100"),
  µg_selenium: direct("1103"),
};

const idsFor = (units: readonly { valueUnit: EvidenceValueUnit }[]) =>
  new Set(units.flatMap(({ valueUnit }) => USDA_RULES[valueUnit]?.ids ?? []));

/** Tallene en matvare må ha for å kunne brukes: de samme som kreves av Matvaretabellen. */
export const USDA_REQUIRED_NUTRIENT_IDS: ReadonlySet<UsdaNutrientId> = idsFor(NUTRIENT_MAPPING);

function measuredIn(raw: RawFood, id: UsdaNutrientId) {
  const measured =
    id === USDA_ENERGY_IDS.calories
      ? raw.calories
      : id === USDA_ENERGY_IDS.energy
        ? raw.energy
        : raw.constituents.find((item) => item.nutrientId === id);
  if (measured && measured.unit !== USDA_NUTRIENT_UNITS[id]) {
    throw new Error(
      `Uventet enhet for ${id} i USDA-matvare ${raw.foodId}: fikk "${measured.unit}", ` +
        `forventet "${USDA_NUTRIENT_UNITS[id]}".`,
    );
  }
  return measured;
}

function nutrientsOf(raw: RawFood): NutrientValue[] {
  return [...NUTRIENT_MAPPING, ...OPTIONAL_NUTRIENT_MAPPING].flatMap(({ valueUnit, label }) => {
    const rule = USDA_RULES[valueUnit];
    if (rule === undefined) return [];
    const measured = rule.ids.flatMap((id) => measuredIn(raw, id) ?? []);
    if (measured.length < rule.ids.length) {
      const missing = rule.ids.filter((id) => measuredIn(raw, id) === undefined);
      if (missing.some((id) => USDA_REQUIRED_NUTRIENT_IDS.has(id))) {
        throw new Error(`USDA-matvare ${raw.foodId} mangler næringsstoff ${missing.join(", ")}.`);
      }
      return []; // Et tall som mangler, er aldri 0.
    }
    const amounts = measured.map((item) => item.quantity);
    // Fire desimaler fjerner bare støyen i flyttallsregningen (1,75 − 0,3 = 1,4500000000000002).
    const quantity = rule.convert
      ? Number(rule.convert.from(...amounts).toFixed(4))
      : (amounts[0] as number);
    const methods = [...new Set(measured.map((item) => item.sourceId))].join(", ");
    return [
      {
        valueUnit,
        label,
        quantity,
        notes:
          (rule.convert ? `Regnet ut fra USDAs tall: ${rule.convert.text}. ` : "") +
          `USDA-kode for metoden: ${methods}.`,
      },
    ];
  });
}

export const USDA_TABLE: NutritionTable = {
  sourceRecordId: USDA_SOURCE_RECORD_ID,
  title: USDA_TITLE,
  idPrefix: "fdc",
  lookupPrefix: "fdc:",
  // Like god kvalitet som Matvaretabellen, men amerikanske varer: andre sorter, oppskrifter og berikning.
  confidence: 0.7,
  nutrients: nutrientsOf,
  sourceMetadata: ({ raw, retrievedAt, snapshotHash }, ingredientId, key) => ({
    id: `srcm-fdc-${key}`,
    sourceRecordId: USDA_SOURCE_RECORD_ID,
    sourceType: "database",
    title: USDA_TITLE,
    url: `https://fdc.nal.usda.gov/food-details/${raw.foodId}/nutrients`,
    publisher: "U.S. Department of Agriculture, Agricultural Research Service",
    publishedAt: "2018-04-01",
    retrievedAt,
    retrievalMethod: "file_import",
    reliabilityTier: "high",
    sourceVersion: "SR Legacy, april 2018",
    snapshotHash,
    license: "Public domain (CC0 1.0). USDA FoodData Central oppgis som kilde.",
    notes:
      `FDC-id ${raw.foodId} («${raw.foodName}») → ${ingredientId}. ` +
      "Brukt fordi Matvaretabellen mangler matvaren. Amerikansk vare.",
  }),
};
