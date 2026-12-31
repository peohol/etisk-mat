import { z } from "zod";
import { IsoDateTime } from "@etisk-mat/domain";
import type { ApiFood } from "./api";
import { RawMeasuredValue } from "./rawSchema";
import {
  MATVARETABELLEN_FOODS_ENDPOINT,
  MATVARETABELLEN_PUBLISHER,
  MATVARETABELLEN_SOURCE_RECORD_ID,
  MATVARETABELLEN_TITLE,
} from "./sourceInfo";

/** Kalorier per 100 g for noen få utvalgte matvarer, slik Matvaretabellen oppgir dem. Lages av et hent-skript. */
export const CaloriesTable = z.object({
  _meta: z.object({
    sourceRecordId: z.literal(MATVARETABELLEN_SOURCE_RECORD_ID),
    endpoint: z.literal(MATVARETABELLEN_FOODS_ENDPOINT),
    attribution: z.string().min(1),
    retrievedAt: IsoDateTime,
  }),
  foods: z.record(
    z.string().min(1),
    z.object({
      foodName: z.string().min(1),
      calories: RawMeasuredValue.extend({
        unit: z.literal("kcal"),
        quantity: z.number().positive(),
      }),
    }),
  ),
});
export type CaloriesTable = z.infer<typeof CaloriesTable>;

/** Bygger tabellen fra API-svaret. Kaster når en matvare eller et tall mangler. */
export function buildCaloriesTable(
  foods: readonly Pick<ApiFood, "foodId" | "foodName" | "calories">[],
  retrievedAt: string,
  foodIds: readonly string[],
): CaloriesTable {
  const byId = new Map(foods.map((food) => [food.foodId, food] as const));
  return CaloriesTable.parse({
    _meta: {
      sourceRecordId: MATVARETABELLEN_SOURCE_RECORD_ID,
      endpoint: MATVARETABELLEN_FOODS_ENDPOINT,
      attribution: `${MATVARETABELLEN_TITLE} (${MATVARETABELLEN_PUBLISHER})`,
      retrievedAt,
    },
    foods: Object.fromEntries(
      [...new Set(foodIds)]
        .sort()
        .map((id) => [id, { foodName: byId.get(id)?.foodName, calories: byId.get(id)?.calories }]),
    ),
  });
}
