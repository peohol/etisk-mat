import { composeRecipeEthicsV2, valueForMoney } from "@etisk-mat/scoring";
import { SCORE_BANDS } from "@etisk-mat/ui";
import type { StudyDish } from "./basis";
import type { Method } from "./simulate";

/* Hva en ny miljøskår gjør med resten av appen: etikkskåren, nivåene, «Mest for pengene» og menyforslagene. Helse,
   dyrevelferd, pris og alle vektene er som i dag. */

export interface AppDish {
  dish: StudyDish;
  environment: number;
  ethics: number;
  /** Null når retten mangler pris. */
  value: number | null;
  /** Det menyforslagene rangerer etter når brukeren setter miljø først. */
  environmentFirst: number;
}

/** Rettene som har alle skårene i dag. Hovedretter regnes som måltid med tilbehør, som i appen. */
export function appDishes(
  dishes: readonly StudyDish[],
  mealOf: (dish: StudyDish) => StudyDish,
  method: Method,
): AppDish[] {
  return dishes.flatMap((dish) => {
    const { app } = mealOf(dish);
    if (!app?.health || !app.welfare || !app.environment) return [];
    const environment = method.score(mealOf(dish)).value;
    const ethics = composeRecipeEthicsV2({
      healthValue: app.health.value,
      environmentValue: environment,
      welfareValue: app.welfare.value,
      healthConfidence: app.health.confidence,
      environmentConfidence: app.environment.confidence,
      welfareConfidence: app.welfare.confidence,
    }).value;
    const nokPerServing = app.nokPerServing ?? undefined;
    return [
      {
        dish,
        environment,
        ethics,
        value: valueForMoney({ ethics, nokPerServing }) ?? null,
        environmentFirst: environment ** 0.5 * app.health.value ** 0.25 * app.welfare.value ** 0.25,
      },
    ];
  });
}

/** Antall skårer i hvert nivå, fra det laveste. */
export const levelCounts = (values: readonly number[]) =>
  SCORE_BANDS.map(({ label }, index) => ({
    label,
    count: values.filter(
      (value) =>
        value >= SCORE_BANDS[index]!.from && value < (SCORE_BANDS[index + 1]?.from ?? Infinity),
    ).length,
  }));
