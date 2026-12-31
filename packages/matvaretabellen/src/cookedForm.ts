import { findFaoDensityRow } from "@etisk-mat/density";
import { CookedForm } from "@etisk-mat/domain";
import { CaloriesTable } from "./caloriesTable";
import tableJson from "./fixtures/matvaretabellen-cooked-form.json";

/**
 * Tørr andel i kokt ris og pasta (#932), regnet fra Matvaretabellen: kaloriene i den kokte varen delt på kaloriene i
 * den samme varen tørr. Vannet gir ingen kalorier, så retten får kaloriene den kokte varen har. Tettheten til den
 * kokte varen er fra FAO/INFOODS.
 *
 * Et menneske eller en agent velger parene her; tallene leses av tabellen, som lages av
 * `pnpm --filter @etisk-mat/matvaretabellen acquire-calories` og aldri redigeres for hånd.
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

export const cookedFormTable: CaloriesTable = CaloriesTable.parse(tableJson);

/** Matvarene tabellen må ha. */
export const COOKED_FORM_FOOD_IDS: readonly string[] = DRY_AND_COOKED_FOODS.flatMap(
  ({ dryFoodId, cookedFoodId }) => [dryFoodId, cookedFoodId],
);

/** Omregningen for ett par. Kaster når kildetallene mangler eller ikke gir en andel i ⟨0, 1]. */
export function cookedFormOf(
  pair: DryAndCookedFood,
  table: CaloriesTable = cookedFormTable,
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
