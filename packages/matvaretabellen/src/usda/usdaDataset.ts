import { z } from "zod";
import { IsoDateTime, nameSearchIndex, type NameSearchIndex } from "@etisk-mat/domain";
import { headlineOf } from "../foodNutrients";
import { SnapshotRow } from "../rawSchema";
import { computeSnapshotHash } from "../snapshotHash";
import {
  USDA_ENERGY_IDS,
  USDA_NUTRIENT_UNITS,
  USDA_SOURCE_RECORD_ID,
  USDA_TABLE,
  type UsdaNutrientId,
} from "./usdaTable";

/** Én matvare i den lagrede tabellen. `amounts` og `methods` følger rekkefølgen i `nutrientIds`. */
export const UsdaFoodRow = z.tuple([
  /** FDC-id. */
  z.string().regex(/^\d{1,10}$/),
  /** Engelsk navn. */
  z.string().min(1),
  /** Varegruppen hos USDA. */
  z.string().min(1),
  z.array(z.number().nonnegative().nullable()),
  /** Koden for hvordan hvert tall er funnet, `null` når tallet mangler. */
  z.array(z.string().min(1).nullable()),
]);
export type UsdaFoodRow = z.infer<typeof UsdaFoodRow>;

const NutrientId = z.custom<UsdaNutrientId>(
  (value) => typeof value === "string" && value in USDA_NUTRIENT_UNITS,
);

/**
 * Den lagrede kopien av SR Legacy (`fixtures/usda-sr-legacy.json`), laget av `import-usda`. Tallene står
 * per 100 g i USDAs egne enheter. Hver matvare valideres når den brukes, ikke hele fila ved oppstart.
 */
export const UsdaDataset = z.object({
  _meta: z.object({
    description: z.string().min(1),
    sourceRecordId: z.literal(USDA_SOURCE_RECORD_ID),
    sourceFile: z.string().min(1),
    retrievedAt: IsoDateTime,
    /** Hash av `foods`, så fila kan kontrolleres mot kilden. */
    contentHash: z.string().regex(/^sha256:[0-9a-f]{64}$/),
    /** Matvarer som er utelatt, per grunn. */
    omitted: z.record(z.string(), z.number().int().nonnegative()),
  }),
  nutrientIds: z.array(NutrientId).min(1),
  /** Metodekode → beskrivelse hos USDA. */
  methods: z.record(z.string(), z.string().min(1)),
  foods: z.array(z.unknown()),
});
export type UsdaDataset = Omit<z.infer<typeof UsdaDataset>, "foods"> & {
  foods: readonly UsdaFoodRow[];
};

interface UsdaCatalogue {
  dataset: UsdaDataset;
  byId: ReadonlyMap<string, UsdaFoodRow>;
  names: NameSearchIndex<UsdaFoodRow>;
}

export function usdaCatalogue(input: unknown): UsdaCatalogue {
  const dataset = UsdaDataset.parse(input) as UsdaDataset;
  return {
    dataset,
    byId: new Map(dataset.foods.map((food) => [food[0], food] as const)),
    names: nameSearchIndex(
      dataset.foods,
      (food) => [food[1]],
      (food) => food[0],
    ),
  };
}

let loaded: Promise<UsdaCatalogue> | undefined;

/** Leser tabellen først når noen spør etter den, så den ikke lastes sammen med resten av pakken. */
function loadUsdaCatalogue(): Promise<UsdaCatalogue> {
  loaded ??= import("../fixtures/usda-sr-legacy.json").then((file) => usdaCatalogue(file.default));
  return loaded;
}

/** Raden på samme form som en rad fra Matvaretabellen, med USDAs egne koder og enheter. */
export function usdaSnapshotRow(dataset: UsdaDataset, food: UsdaFoodRow): SnapshotRow {
  const [foodId, foodName, foodGroupId, amounts, methods] = UsdaFoodRow.parse(food);
  const measured = new Map(
    dataset.nutrientIds.flatMap((nutrientId, index) => {
      const quantity = amounts[index];
      const sourceId = methods[index];
      return quantity === null || quantity === undefined || !sourceId
        ? []
        : [
            [
              nutrientId as string,
              { nutrientId, sourceId, quantity, unit: USDA_NUTRIENT_UNITS[nutrientId] },
            ] as const,
          ];
    }),
  );
  const energy = (id: UsdaNutrientId) => {
    const value = measured.get(id);
    measured.delete(id);
    return value && { sourceId: value.sourceId, quantity: value.quantity, unit: value.unit };
  };
  const raw = {
    foodId,
    foodName,
    foodGroupId,
    energy: energy(USDA_ENERGY_IDS.energy),
    calories: energy(USDA_ENERGY_IDS.calories),
    constituents: [...measured.values()].sort((a, b) => a.nutrientId.localeCompare(b.nutrientId)),
  };
  return SnapshotRow.parse({
    retrievedAt: dataset._meta.retrievedAt,
    snapshotHash: computeSnapshotHash(raw),
    raw,
  });
}

const EMPTY_MESSAGE = "Tallene fra USDA er ikke lagt inn ennå.";

export interface UsdaCandidate {
  foodId: string;
  foodName: string;
  group: string;
  /** Hovedtallene per 100 g, i samme enheter som for Matvaretabellen. `null` = ikke oppgitt. */
  nutrientsPer100g: Record<string, number | null>;
}

/** Matvarer i USDA-tabellen som passer et engelsk søkeord. */
export async function usdaCandidates(
  query: string,
  options: { limit?: number; catalogue?: UsdaCatalogue } = {},
): Promise<{ ok: true; candidates: UsdaCandidate[] } | { ok: false; message: string }> {
  const { dataset, names } = options.catalogue ?? (await loadUsdaCatalogue());
  if (dataset.foods.length === 0) return { ok: false, message: EMPTY_MESSAGE };
  return {
    ok: true,
    candidates: names.search(query, options.limit ?? 10).map((food) => ({
      foodId: food[0],
      foodName: food[1],
      group: food[2],
      nutrientsPer100g: headlineOf(USDA_TABLE.nutrients(usdaSnapshotRow(dataset, food).raw)),
    })),
  };
}

export type UsdaAcquisition =
  | { ok: true; foodName: string; row: SnapshotRow; sourceCodes: Record<string, string> }
  | { ok: false; code: "not_found" | "invalid" | "unavailable"; message: string };

/** Henter én matvare fra den lagrede USDA-tabellen som rådata for en ny rad i databasen. */
export async function acquireUsdaSnapshot(
  foodId: string,
  options: { catalogue?: UsdaCatalogue } = {},
): Promise<UsdaAcquisition> {
  const { dataset, byId } = options.catalogue ?? (await loadUsdaCatalogue());
  if (dataset.foods.length === 0) return { ok: false, code: "unavailable", message: EMPTY_MESSAGE };
  const food = byId.get(foodId);
  if (food === undefined) {
    return {
      ok: false,
      code: "not_found",
      message: `FDC-id ${foodId} finnes ikke i USDA-tabellen vår. Bruk nutrition_candidates med source «usda».`,
    };
  }
  try {
    const row = usdaSnapshotRow(dataset, food);
    USDA_TABLE.nutrients(row.raw); // Kaster når et påkrevd tall mangler.
    const codes = [row.raw.energy, row.raw.calories, ...row.raw.constituents].map(
      (item) => item.sourceId,
    );
    const sourceCodes = Object.fromEntries(
      [...new Set(codes)].sort().map((code) => {
        const description = dataset.methods[code];
        if (!description) throw new Error(`metodekoden «${code}» mangler beskrivelse`);
        return [code, description];
      }),
    );
    return { ok: true, foodName: food[1], row, sourceCodes };
  } catch (error) {
    return {
      ok: false,
      code: "invalid",
      message: `Matvaren mangler data vi trenger: ${error instanceof Error ? error.message : "ukjent feil"}`,
    };
  }
}
