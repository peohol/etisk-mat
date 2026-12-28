import { z } from "zod";
import { findFaoDensityRow } from "@etisk-mat/density";
import { CookedForm, IsoDateTime } from "@etisk-mat/domain";
import type { ApiFood } from "./api";
import { RawMeasuredValue } from "./rawSchema";
import {
  MATVARETABELLEN_FOODS_ENDPOINT,
  MATVARETABELLEN_PUBLISHER,
  MATVARETABELLEN_SOURCE_RECORD_ID,
  MATVARETABELLEN_TITLE,
} from "./sourceInfo";
import tableJson from "./fixtures/matvaretabellen-cooked-form.json";

/**
 * Tørr andel i kokt ris og pasta (#932), regnet fra Matvaretabellen: kaloriene i den kokte varen delt på kaloriene i
 * den samme varen tørr. Vannet gir ingen kalorier, så retten får kaloriene den kokte varen har. Tettheten til den
 * kokte varen er fra FAO/INFOODS.
 *
 * Et menneske eller en agent velger parene her; tallene leses av tabellen, som lages av
 * `pnpm --filter @etisk-mat/matvaretabellen acquire-cooked-form` og aldri redigeres for hånd.
 */
export interface DryAndCookedFood {
  dryFoodId: string;
  cookedFoodId: string;
  /** Raden i FAO/INFOODS med tettheten til den kokte varen. */
  faoFoodName: string;
}

const COOKED_RICE = "Rice, white, boiled";
const COOKED_PASTA = "Pasta/ noodles, boiled";

export const DRY_AND_COOKED_FOODS: readonly DryAndCookedFood[] = [
  // Langkornet, basmati, jasmin og parboiled.
  { dryFoodId: "05.212", cookedFoodId: "05.289", faoFoodName: COOKED_RICE },
  { dryFoodId: "05.305", cookedFoodId: "05.337", faoFoodName: COOKED_RICE },
  { dryFoodId: "05.306", cookedFoodId: "05.338", faoFoodName: COOKED_RICE },
  { dryFoodId: "05.022", cookedFoodId: "05.125", faoFoodName: COOKED_RICE },
  // Naturris. FAO har ingen egen rad for den.
  { dryFoodId: "05.021", cookedFoodId: "05.255", faoFoodName: "Rice, boiled" },
  // Vanlig pasta og fullkornspasta.
  { dryFoodId: "05.016", cookedFoodId: "05.130", faoFoodName: COOKED_PASTA },
  { dryFoodId: "05.332", cookedFoodId: "05.335", faoFoodName: COOKED_PASTA },
];

/** Kalorier per 100 g for matvarene i `DRY_AND_COOKED_FOODS`, slik kilden oppgir dem. */
export const CookedFormTable = z.object({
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
export type CookedFormTable = z.infer<typeof CookedFormTable>;

/** Bygger tabellen fra API-svaret. Kaster når en matvare eller et tall mangler. */
export function buildCookedFormTable(
  foods: readonly Pick<ApiFood, "foodId" | "foodName" | "calories">[],
  retrievedAt: string,
  pairs: readonly DryAndCookedFood[] = DRY_AND_COOKED_FOODS,
): CookedFormTable {
  const byId = new Map(foods.map((food) => [food.foodId, food] as const));
  const ids = [...new Set(pairs.flatMap((pair) => [pair.dryFoodId, pair.cookedFoodId]))].sort();
  return CookedFormTable.parse({
    _meta: {
      sourceRecordId: MATVARETABELLEN_SOURCE_RECORD_ID,
      endpoint: MATVARETABELLEN_FOODS_ENDPOINT,
      attribution: `${MATVARETABELLEN_TITLE} (${MATVARETABELLEN_PUBLISHER})`,
      retrievedAt,
    },
    foods: Object.fromEntries(
      ids.map((id) => [id, { foodName: byId.get(id)?.foodName, calories: byId.get(id)?.calories }]),
    ),
  });
}

export const cookedFormTable: CookedFormTable = CookedFormTable.parse(tableJson);

/** Omregningen for ett par. Kaster når kildetallene mangler eller ikke gir en andel i ⟨0, 1]. */
export function cookedFormOf(
  pair: DryAndCookedFood,
  table: CookedFormTable = cookedFormTable,
): CookedForm {
  const dry = table.foods[pair.dryFoodId]?.calories.quantity;
  const cooked = table.foods[pair.cookedFoodId]?.calories.quantity;
  return CookedForm.parse({
    dryFraction: dry && cooked && cooked / dry,
    densityGramPerMl: findFaoDensityRow(pair.faoFoodName)?.densityGramPerMl,
  });
}

const PAIR_BY_DRY_FOOD_ID = new Map(
  DRY_AND_COOKED_FOODS.map((pair) => [pair.dryFoodId, pair] as const),
);

/** Omregningen for en tørr matvare, eller `undefined` når vi ikke har den kokte varen. */
export function cookedFormFor(dryFoodId: string): CookedForm | undefined {
  const pair = PAIR_BY_DRY_FOOD_ID.get(dryFoodId);
  return pair && cookedFormOf(pair);
}
