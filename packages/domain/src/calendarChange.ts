import { z } from "zod";
import { Id, IsoDate, Uuid } from "./common";
import { canPlanOn, Portions, type MealId, type PlannedDish } from "./mealCalendar";
import { holdsUntil } from "./mealPortions";

/**
 * Endringer i kalenderen som utføres samlet: alle eller ingen. Brukes av brukerens egen KI-agent
 * (docs/plans/maltidsplanlegging-teknisk.md, del 7). Reglene for hva som er lov, er de samme som når brukeren gjør det
 * selv, og det som er låst eller laget, stoppes i tillegg i databasen.
 */
export const CalendarChange = z.discriminatedUnion("do", [
  z
    .object({
      do: z.literal("add"),
      date: IsoDate,
      recipeId: Id,
      servings: Portions.shape.servings.unwrap().optional(),
    })
    .strict(),
  z.object({ do: z.literal("replace"), dishId: Uuid, recipeId: Id }).strict(),
  z.object({ do: z.literal("move"), dishId: Uuid, date: IsoDate }).strict(),
  z.object({ do: z.literal("remove"), dishId: Uuid }).strict(),
  z.object({ do: z.literal("lock"), dishId: Uuid, locked: z.boolean() }).strict(),
]);
export type CalendarChange = z.infer<typeof CalendarChange>;

export type CalendarChangeProblem =
  | { code: "unknown_dish"; dishId: string }
  | { code: "day_not_open"; date: IsoDate }
  | { code: "locked" | "cooked" | "leftovers"; dish: PlannedDish }
  | { code: "leftovers_too_far"; dish: PlannedDish; date: IsoDate }
  | { code: "already_there"; recipeId: string; date: IsoDate }
  /** Dagen får flere retter til samme måltid enn den hadde. */
  | { code: "day_taken"; date: IsoDate; recipeIds: string[] };

interface Slot {
  date: IsoDate;
  recipeId: string;
  locked: boolean;
  /** Mangler for det som legges inn nå. */
  dish?: PlannedDish;
}

/**
 * Det som hindrer endringene, regnet mot `planned` i rekkefølgen de står. Tom når alt er lov. Endrer ingenting.
 * `allowSharedDays` når brukeren har bedt om to retter samme dag.
 */
export function calendarChangeProblems(
  planned: readonly PlannedDish[],
  changes: readonly CalendarChange[],
  { meal, today, allowSharedDays }: { meal: MealId; today: IsoDate; allowSharedDays: boolean },
): CalendarChangeProblem[] {
  const problems: CalendarChangeProblem[] = [];
  const slots = new Map<string, Slot>(
    planned
      .filter((dish) => dish.meal === meal)
      .map((dish) => [
        dish.id,
        { date: dish.date, recipeId: dish.recipeId, locked: dish.locked, dish },
      ]),
  );
  const touched = new Set<IsoDate>();
  /** Flere retter på dagen enn den hadde fra før. Rester regnes ikke med, som i menyforslaget. */
  const dinnersOn = (all: Iterable<Slot>, date: IsoDate) =>
    [...all].filter((slot) => slot.date === date && !slot.dish?.leftoversOf);
  const before = [...slots.values()].map((slot) => ({ ...slot }));

  const place = (key: string, slot: Slot): void => {
    if (!canPlanOn(slot.date, today)) problems.push({ code: "day_not_open", date: slot.date });
    const same = [...slots].some(
      ([other, { date, recipeId }]) =>
        other !== key && date === slot.date && recipeId === slot.recipeId,
    );
    if (same) problems.push({ code: "already_there", recipeId: slot.recipeId, date: slot.date });
    touched.add(slot.date);
    slots.set(key, slot);
  };

  for (const [index, change] of changes.entries()) {
    if (change.do === "add") {
      const { date, recipeId } = change;
      place(`ny-${index}`, { date, recipeId, locked: false });
      continue;
    }
    const slot = slots.get(change.dishId);
    if (!slot?.dish) {
      problems.push({ code: "unknown_dish", dishId: change.dishId });
      continue;
    }
    const { dish } = slot;
    if (dish.cooked || dish.leftoversOf?.eaten) {
      problems.push({ code: "cooked", dish });
      continue;
    }
    if (change.do === "lock") {
      // Rester følger retten de kommer fra, og kan ikke låses for seg.
      if (dish.leftoversOf) problems.push({ code: "leftovers", dish });
      else slots.set(dish.id, { ...slot, locked: change.locked });
      continue;
    }
    if (slot.locked) {
      problems.push({ code: "locked", dish });
      continue;
    }
    if (change.do === "remove") {
      slots.delete(dish.id);
      for (const [key, { dish: other }] of slots)
        if (other?.leftoversOf?.dishId === dish.id) slots.delete(key);
    } else if (change.do === "replace") {
      if (dish.leftoversOf) problems.push({ code: "leftovers", dish });
      else place(dish.id, { ...slot, recipeId: change.recipeId });
    } else if (!holdsUntil(dish, change.date))
      problems.push({ code: "leftovers_too_far", dish, date: change.date });
    else place(dish.id, { ...slot, date: change.date });
  }

  if (!allowSharedDays)
    for (const date of [...touched].sort()) {
      const now = dinnersOn(slots.values(), date);
      if (now.length > 1 && now.length > dinnersOn(before, date).length)
        problems.push({
          code: "day_taken",
          date,
          recipeIds: now.map(({ recipeId }) => recipeId),
        });
    }
  return problems;
}
