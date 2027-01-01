import { chosenAdditions } from "@etisk-mat/domain";
import type { CalendarDish } from "@/lib/meal-calendar/server";
import { lowerFirst, wordList } from "@/lib/text";

/** Navnet på raden i kalenderen: «Falafel», eller «Rester av falafel». */
export function dishTitle({ recipe, leftoversOf }: CalendarDish): string {
  if (!recipe) return leftoversOf ? "Restene" : "Retten";
  return leftoversOf ? `Rester av ${lowerFirst(recipe.title)}` : recipe.title;
}

/** «ris og revet kål», eller null når retten er uten tilbehør. */
export function sidesText({
  sideChoices,
  sides,
}: Pick<CalendarDish, "sideChoices" | "sides">): string | null {
  const names = chosenAdditions(sideChoices, sides).map(({ label }) => label);
  return names.length > 0 ? wordList(names) : null;
}
