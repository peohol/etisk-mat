import { composeRecipeEthicsV2, valueForMoney } from "@etisk-mat/scoring";
import { SCORE_BANDS } from "@etisk-mat/ui";
import { dinnerValue } from "@/lib/menu-proposal/weights";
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
  /** Verdien i menyforslagene (0–100, i trinn på 5) uten og med miljø først. Null når retten ikke får noen verdi. */
  menu: number | null;
  menuEnvironmentFirst: number | null;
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
    const composed = composeRecipeEthicsV2({
      healthValue: app.health.value,
      environmentValue: environment,
      welfareValue: app.welfare.value,
      healthConfidence: app.health.confidence,
      environmentConfidence: app.environment.confidence,
      welfareConfidence: app.welfare.confidence,
    });
    const ethics = composed.value;
    const nokPerServing = app.nokPerServing ?? undefined;
    const basis = {
      scores: [
        { dimension: "health" as const, ...app.health },
        { dimension: "environment" as const, ...app.environment, value: environment },
        { dimension: "welfare" as const, ...app.welfare },
        { dimension: "ethics" as const, value: ethics, confidence: composed.confidence },
      ],
      comparablePriceNok: nokPerServing,
    };
    const menu = (priority: "balansert" | "miljo") => {
      const value = dinnerValue(basis, priority, 1);
      return value === undefined ? null : Math.round(value * 100);
    };
    return [
      {
        dish,
        environment,
        ethics,
        value: valueForMoney({ ethics, nokPerServing }) ?? null,
        menu: menu("balansert"),
        menuEnvironmentFirst: menu("miljo"),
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
