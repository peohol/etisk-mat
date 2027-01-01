import type { IsoDate } from "./common";
import {
  canPlanOn,
  moveTo,
  swapDays,
  swapPartner,
  type DayDish,
  type DishMove,
  type PlannedDish,
} from "./mealCalendar";
import { cookingDay, leftoverDays } from "./mealPortions";

export interface DayMove<Dish> {
  moves: DishMove[];
  /** Retten som bytter dag med den som flyttes. */
  partner: Dish | null;
}

/** Kan retten eller restene flyttes i det hele tatt? */
export const canBeMoved = ({ locked, cooked, leftoversOf }: DayDish): boolean =>
  !locked && !cooked && !leftoversOf?.eaten;

/**
 * Det som skjer når retten legges på en annen dag: den bytter plass med retten der, eller legges til. `null` når den
 * ikke kan ligge der. Samme svar enten dagen velges fra en liste eller retten dras dit.
 */
export function moveToDay<Dish extends DayDish>(
  dish: DayDish,
  date: IsoDate,
  planned: readonly Dish[],
  today: IsoDate,
): DayMove<Dish> | null {
  if (!canBeMoved(dish) || date === dish.date || !canPlanOn(date, today)) return null;
  const { leftoversOf } = dish;
  if (leftoversOf && !leftoverDays(cookingDay(leftoversOf)).includes(date)) return null;
  const ofTheDay = planned.filter((other) => other.date === date);
  if (ofTheDay.some(({ recipeId }) => recipeId === dish.recipeId)) return null;
  // En rett fra i går kan ikke bytte plass: dagen som har vært, skal ikke få en ny rett.
  const partner = canPlanOn(dish.date, today) ? swapPartner(dish, ofTheDay) : null;
  return { moves: partner ? swapDays(dish, partner) : [moveTo(dish, date)], partner };
}

/** Rettene slik de ligger når flyttingene er gjort. */
export const withMoves = <Dish extends Pick<PlannedDish, "id" | "date">>(
  dishes: readonly Dish[],
  moves: readonly DishMove[],
): Dish[] =>
  dishes.map((dish) => {
    const move = moves.find(({ id }) => id === dish.id);
    return move ? { ...dish, date: move.to } : dish;
  });
