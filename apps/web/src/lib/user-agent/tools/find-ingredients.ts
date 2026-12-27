import { z } from "zod";
import type { KnownIngredient } from "../menu-data";
import { menuTool } from "../tool";

const MAX_HITS = 5;

/** 0 = samme navn, 1 = begynner likt, 2 = navnet inneholder ordet. Lavest først. */
function matchRank({ name, aliases }: KnownIngredient, wanted: string): number | null {
  const names = [name, ...aliases].map((item) => item.toLocaleLowerCase("nb"));
  if (names.includes(wanted)) return 0;
  if (names.some((item) => item.startsWith(wanted))) return 1;
  return names.some((item) => item.includes(wanted)) ? 2 : null;
}

export const findIngredientsTool = menuTool({
  name: "find_ingredients",
  title: "Finn ingredienser",
  description:
    "Finner id-ene til varer brukeren nevner. Bruk grunnform («spinat», ikke «litt fersk spinat»). Tomt svar betyr at ingen oppskrift bruker varen.",
  input: z.object({ names: z.array(z.string().trim().min(2).max(80)).min(1).max(40) }).strict(),
  run({ ingredientById, recipes, pantry }, { names }) {
    const usage = new Map<string, number>();
    for (const { view } of recipes) {
      for (const { id } of view.allIngredients) usage.set(id, (usage.get(id) ?? 0) + 1);
    }
    return Object.fromEntries(
      names.map((name) => {
        const wanted = name.toLocaleLowerCase("nb");
        const hits = [...ingredientById.values()]
          .flatMap((ingredient) => {
            const rank = matchRank(ingredient, wanted);
            return rank === null ? [] : [{ ingredient, rank }];
          })
          .sort(
            (a, b) => a.rank - b.rank || a.ingredient.name.localeCompare(b.ingredient.name, "nb"),
          );
        return [
          name,
          hits.slice(0, MAX_HITS).map(({ ingredient: { id, name, category } }) => ({
            id,
            name,
            category,
            recipes: usage.get(id) ?? 0,
            ...(pantry.has(id) ? { atHome: true } : {}),
          })),
        ];
      }),
    );
  },
});
