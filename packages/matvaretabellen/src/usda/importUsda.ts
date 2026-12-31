import { computeSnapshotHash } from "../snapshotHash";
import {
  USDA_NUTRIENT_UNITS,
  USDA_REQUIRED_NUTRIENT_IDS,
  USDA_SOURCE_RECORD_ID,
  type UsdaNutrientId,
} from "./usdaTable";
import { type UsdaDataset, UsdaFoodRow } from "./usdaDataset";
import type { UsdaWeightDataset } from "./usdaWeights";

/** Filene i USDAs nedlastingspakke for SR Legacy som importen leser. */
export const USDA_FILES = [
  "food.csv",
  "food_category.csv",
  "food_nutrient.csv",
  "food_nutrient_derivation.csv",
  "nutrient.csv",
] as const;
export type UsdaFiles = Record<(typeof USDA_FILES)[number], string>;

/** Ferdige retter, barnemat og restaurantmat er ikke ingredienser (som for AGRIBALYSE). */
const OMITTED_CATEGORIES: ReadonlySet<string> = new Set([
  "Baby Foods",
  "Fast Foods",
  "Meals, Entrees, and Side Dishes",
  "Restaurant Foods",
]);

/** Koden vi bruker når USDA ikke oppgir metoden for et tall. */
const NO_METHOD = "ukjent";

/** Leser CSV med anførselstegn. Kolonnene hentes på navn, og en kolonne som mangler, stopper importen. */
function readCsv<K extends string>(text: string, file: string, columns: readonly K[]) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const endRow = () => {
    row.push(field);
    if (row.length > 1 || field !== "") rows.push(row);
    row = [];
    field = "";
  };
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") endRow();
    else if (char !== "\r") field += char;
  }
  endRow();
  const [header = [], ...body] = rows;
  const positions = columns.map((column) => {
    const position = header.indexOf(column);
    if (position === -1) throw new Error(`${file} mangler kolonnen «${column}».`);
    return [column, position] as const;
  });
  return body.map(
    (cells) =>
      Object.fromEntries(
        positions.map(([column, position]) => [column, (cells[position] ?? "").trim()]),
      ) as Record<K, string>,
  );
}

const UNIT_NAMES: Readonly<Record<string, string>> = {
  G: "g",
  MG: "mg",
  UG: "µg",
  KCAL: "kcal",
  KJ: "kJ",
};

const nutrientIds = Object.keys(USDA_NUTRIENT_UNITS) as UsdaNutrientId[];

/** Kontrollerer at USDA fortsatt oppgir hvert næringsstoff i enheten vi regner med. */
function checkUnits(nutrientCsv: string): void {
  const units = new Map(
    readCsv(nutrientCsv, "nutrient.csv", ["id", "unit_name"]).map((row) => [row.id, row.unit_name]),
  );
  for (const id of nutrientIds) {
    const unit = UNIT_NAMES[units.get(id)?.toUpperCase() ?? ""];
    if (unit !== USDA_NUTRIENT_UNITS[id]) {
      throw new Error(
        `Næringsstoff ${id} har enheten «${units.get(id) ?? "ukjent"}» hos USDA, ventet «${USDA_NUTRIENT_UNITS[id]}».`,
      );
    }
  }
}

/** Bygger den lagrede tabellen fra USDAs CSV-filer. Ren funksjon; skriptet `import-usda` leser og skriver. */
export function buildUsdaDataset(
  files: UsdaFiles,
  meta: { sourceFile: string; retrievedAt: string },
): UsdaDataset {
  checkUnits(files["nutrient.csv"]);
  const categories = new Map(
    readCsv(files["food_category.csv"], "food_category.csv", ["id", "description"]).map((row) => [
      row.id,
      row.description,
    ]),
  );
  const derivations = new Map(
    readCsv(files["food_nutrient_derivation.csv"], "food_nutrient_derivation.csv", [
      "id",
      "code",
      "description",
    ]).map((row) => [row.id, row]),
  );

  const position = new Map(nutrientIds.map((id, index) => [id as string, index]));
  const byFood = new Map<string, { amounts: (number | null)[]; methods: (string | null)[] }>();
  const methods: Record<string, string> = {};
  for (const row of readCsv(files["food_nutrient.csv"], "food_nutrient.csv", [
    "fdc_id",
    "nutrient_id",
    "amount",
    "derivation_id",
  ])) {
    const index = position.get(row.nutrient_id);
    if (index === undefined || row.amount === "") continue;
    const amount = Number(row.amount);
    if (!Number.isFinite(amount) || amount < 0) {
      throw new Error(`Ugyldig tall for ${row.nutrient_id} i matvare ${row.fdc_id}: ${row.amount}`);
    }
    const food = byFood.get(row.fdc_id) ?? {
      amounts: nutrientIds.map(() => null),
      methods: nutrientIds.map(() => null),
    };
    byFood.set(row.fdc_id, food);
    if (food.amounts[index] !== null) {
      throw new Error(`Matvare ${row.fdc_id} har næringsstoff ${row.nutrient_id} to ganger.`);
    }
    const derivation = derivations.get(row.derivation_id);
    const code = derivation?.code || NO_METHOD;
    methods[code] ??= derivation?.description || "USDA oppgir ikke metoden.";
    food.amounts[index] = amount;
    food.methods[index] = code;
  }

  const omitted = { "ferdigmat, barnemat og restaurantmat": 0, "mangler et tall vi trenger": 0 };
  const foods: UsdaFoodRow[] = [];
  for (const row of readCsv(files["food.csv"], "food.csv", [
    "fdc_id",
    "description",
    "food_category_id",
  ])) {
    const category = categories.get(row.food_category_id) ?? "Ukjent varegruppe";
    if (OMITTED_CATEGORIES.has(category)) {
      omitted["ferdigmat, barnemat og restaurantmat"] += 1;
      continue;
    }
    const values = byFood.get(row.fdc_id);
    if (
      values === undefined ||
      nutrientIds.some(
        (id, index) => USDA_REQUIRED_NUTRIENT_IDS.has(id) && values.amounts[index] === null,
      )
    ) {
      omitted["mangler et tall vi trenger"] += 1;
      continue;
    }
    foods.push(
      UsdaFoodRow.parse([row.fdc_id, row.description, category, values.amounts, values.methods]),
    );
  }
  foods.sort((a, b) => Number(a[0]) - Number(b[0]));
  const used = new Set(foods.flatMap((food) => food[4]));
  return {
    _meta: {
      description:
        "USDA FoodData Central, SR Legacy (april 2018): næringsinnhold per 100 g for råvarer og ingredienser.",
      sourceRecordId: USDA_SOURCE_RECORD_ID,
      ...meta,
      contentHash: computeSnapshotHash(foods),
      omitted,
    },
    nutrientIds,
    methods: Object.fromEntries(
      Object.entries(methods)
        .filter(([code]) => used.has(code))
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
    foods,
  };
}

/** Fila slik den lagres: én matvare per linje, så en ny utgave gir en lesbar diff. */
export function formatUsdaDataset({ foods, ...rest }: UsdaDataset): string {
  const head = JSON.stringify(rest, null, 2).replace(/\n\}$/, "");
  const lines = foods.map((food) => `    ${JSON.stringify(food)}`).join(",\n");
  return `${head},\n  "foods": [${lines ? `\n${lines}\n  ` : ""}]\n}\n`;
}

/** Filene `import-usda-weights` leser. */
export const USDA_WEIGHT_FILES = ["food.csv", "food_portion.csv"] as const;

/** Vektene for husholdningsmål, for de oppgitte matvarene. Mangler én av dem hos USDA, stopper importen. */
export function buildUsdaWeights(
  files: Record<(typeof USDA_WEIGHT_FILES)[number], string>,
  fdcIds: readonly string[],
  meta: { sourceFile: string; retrievedAt: string },
): UsdaWeightDataset {
  const names = new Map(
    readCsv(files["food.csv"], "food.csv", ["fdc_id", "description"]).map((row) => [
      row.fdc_id,
      row.description,
    ]),
  );
  const portions = readCsv(files["food_portion.csv"], "food_portion.csv", [
    "fdc_id",
    "amount",
    "modifier",
    "gram_weight",
  ]);
  const foods = [...fdcIds].sort().map((fdcId) => {
    const measures = portions
      .filter((row) => row.fdc_id === fdcId)
      .map((row) => ({
        amount: Number(row.amount),
        measure: row.modifier,
        grams: Number(row.gram_weight),
      }));
    const description = names.get(fdcId);
    if (!description || measures.length === 0) {
      throw new Error(`USDA har ingen vekter for matvare ${fdcId}.`);
    }
    return { fdcId, description, measures };
  });
  return {
    _meta: {
      description:
        "USDA FoodData Central, SR Legacy (april 2018): vekten av husholdningsmål, bare for matvarene vi bruker.",
      sourceRecordId: USDA_SOURCE_RECORD_ID,
      ...meta,
      contentHash: computeSnapshotHash(foods),
    },
    foods,
  };
}
