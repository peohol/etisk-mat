import type { CalendarDish } from "@/lib/meal-calendar/server";
import { lowerFirst } from "@/lib/text";

/** Navnet på raden i kalenderen: «Falafel», eller «Rester av falafel». */
export function dishTitle({ recipe, leftoversOf }: CalendarDish): string {
  if (!recipe) return leftoversOf ? "Restene" : "Retten";
  return leftoversOf ? `Rester av ${lowerFirst(recipe.title)}` : recipe.title;
}
