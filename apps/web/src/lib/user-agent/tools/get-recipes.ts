import { z } from "zod";
import { Id } from "@etisk-mat/domain";
import { servingsNote } from "@/lib/format-servings";
import { fmtQty, formatEnvironmentValue } from "@/lib/format-quantity";
import type { RecipeView } from "@/lib/recipe-data";
import { ingredientLine, recipeSummary } from "../present";
import { ToolInputError, menuTool } from "../tool";

const SECTIONS = {
  ingredients: (view: RecipeView, scale: number) =>
    view.ingredients.map((line) => ({ id: line.ingredientId, text: ingredientLine(line, scale) })),
  steps: (view: RecipeView) => {
    const split = [...view.preparationSteps, ...view.cookingSteps];
    return split.length > 0 ? split : view.steps;
  },
  /** Per porsjon. */
  nutrition: (view: RecipeView) =>
    view.nutritionRows === null
      ? "ukjent"
      : {
          perServing: Object.fromEntries(
            view.nutritionRows.map(({ label, amountPerServing, unit, partial }) => [
              label,
              `${partial ? "minst" : "ca."} ${fmtQty(amountPerServing)} ${unit}`,
            ]),
          ),
          ...(view.nutritionComplete ? {} : { note: "Noen varer mangler tall, så alt er minst." }),
        },
  environment: (view: RecipeView) =>
    view.environmentRows === null
      ? "ukjent"
      : Object.fromEntries(
          view.environmentRows.map(({ label, unit, amountPerServing, partial }) => [
            label,
            `${partial ? "minst" : "ca."} ${formatEnvironmentValue(unit, amountPerServing)} per porsjon`,
          ]),
        ),
} as const;
type Section = keyof typeof SECTIONS;
const SECTION_NAMES = Object.keys(SECTIONS) as [Section, ...Section[]];

export const getRecipesTool = menuTool({
  name: "get_recipes",
  title: "Hent oppskrifter",
  description:
    "Detaljer om inntil sju oppskrifter. Be bare om delene du trenger. Mengdene regnes om til antall porsjoner.",
  input: z
    .object({
      ids: z.array(Id).min(1).max(7),
      include: z.array(z.enum(SECTION_NAMES)).default(["ingredients"]),
      servings: z.number().positive().max(100).optional().describe("Uten: oppskriftens eget."),
    })
    .strict(),
  run({ recipeById }, { ids, include, servings }) {
    const unknown = ids.filter((id) => !recipeById.has(id));
    if (unknown.length > 0) {
      throw new ToolInputError(
        `Ukjente oppskrifter: ${unknown.join(", ")}. Bruk id-ene fra search_recipes.`,
      );
    }
    return ids.flatMap((id) => {
      const view = recipeById.get(id);
      if (view === undefined) return [];
      const note = servingsNote(view);
      return [
        {
          ...recipeSummary(view),
          ...(note === null ? {} : { servingsNote: note }),
          source: view.source.title,
          ...(servings === undefined ? {} : { quantitiesFor: `${servings} porsjoner` }),
          ...Object.fromEntries(
            [...new Set(include)].map((section) => [
              section,
              SECTIONS[section](view, (servings ?? view.servings) / view.servings),
            ]),
          ),
        },
      ];
    });
  },
});
