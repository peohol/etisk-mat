import { reversedMoves, type DayMove, type IsoDate } from "@etisk-mat/domain";
import { moveDishes } from "@/app/kalender/actions";
import { relativeDay } from "@/lib/meal-calendar/dates";
import type { CalendarDish } from "@/lib/meal-calendar/server";
import { useAnnounce } from "./CalendarNotices";
import { dishTitle } from "./dish-title";
import type { useShoppingPreview } from "./ShoppingPreview";
import type { useCalendarAction } from "./useCalendarAction";

/**
 * Flytter en rett, eller lar to bytte dag: endres handlelista, vises det først, og flyttingen kan angres. Brukes både
 * når dagen velges fra lista og når retten dras.
 */
export function useMoveDish({
  run,
  preview,
  onDone,
  onError,
}: Pick<ReturnType<typeof useCalendarAction>, "run"> &
  Pick<ReturnType<typeof useShoppingPreview>, "preview"> & {
    onDone: () => void;
    onError: (error: string) => void;
  }) {
  const announce = useAnnounce();
  return (
    dish: CalendarDish,
    { moves, partner }: DayMove<CalendarDish>,
    date: IsoDate,
    today: IsoDate,
  ) =>
    preview({ kind: "move", moves }, partner ? "Bytt dag" : "Flytt", () =>
      run(() => moveDishes(moves), {
        onSuccess: () => {
          onDone();
          announce({
            text: partner
              ? `${dishTitle(dish)} og ${dishTitle(partner)} har byttet dag.`
              : `${dishTitle(dish)} er flyttet til ${relativeDay(date, today)}.`,
            undo: () => moveDishes(reversedMoves(moves)),
          });
        },
        onError,
      }),
    );
}
