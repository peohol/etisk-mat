import { z } from "zod";
import { Id } from "@etisk-mat/domain";
import { servingsContext, servingsNote } from "@/lib/format-servings";
import { fmtQty, formatEnvironmentValue } from "@/lib/format-quantity";
import { shownQuantities, type ShownQuantities } from "@/lib/practical-quantities";
import type { RecipeView } from "@/lib/recipe-data";
import { shownPerServing } from "@/lib/rounded-portion";
import { ingredientLine, recipeSummary } from "../present";
import { scaleFor } from "../menu-data";
import { ToolInputError, menuTool } from "../tool";

const SECTIONS = {
  ingredients: (view: RecipeView, shown: ShownQuantities) =>
    view.ingredients.map(({ ingredientId }, index) => ({
      id: ingredientId,
      text: ingredientLine(view, shown, index),
    })),
  steps: (view: RecipeView, { stepText }: ShownQuantities) =>
    view.instructions.map((text) => stepText(text)),
  /** Per porsjon. */
  nutrition: (view: RecipeView, shown: ShownQuantities, factor: number) =>
    view.nutritionRows === null
      ? "ukjent"
      : {
          perServing: Object.fromEntries(
            view.nutritionRows.map(({ label, sourceUnit, unit, partial }) => [
              label,
              `${partial ? "minst" : "ca."} ${fmtQty(
                shownPerServing(view, shown, ({ nutrients }) => nutrients[sourceUnit], factor),
              )} ${unit}`,
            ]),
          ),
          ...(view.nutritionComplete ? {} : { note: "Noen varer mangler tall, så alt er minst." }),
        },
  environment: (view: RecipeView, shown: ShownQuantities, factor: number) =>
    view.environmentRows === null
      ? "ukjent"
      : Object.fromEntries(
          view.environmentRows.map(({ label, unit, partial }) => [
            label,
            `${partial ? "minst" : "ca."} ${formatEnvironmentValue(
              unit,
              shownPerServing(view, shown, ({ environment }) => environment[unit], factor),
            )} per porsjon`,
          ]),
        ),
} as const;
type Section = keyof typeof SECTIONS;
const SECTION_NAMES = Object.keys(SECTIONS) as [Section, ...Section[]];

export const getRecipesTool = menuTool({
  name: "get_recipes",
  title: "Hent oppskrifter",
  description:
    "Detaljer om inntil sju oppskrifter. Be bare om delene du trenger. Mengdene er alt tilpasset antall porsjoner og lette å måle opp, så gjengi dem som de står.",
  input: z
    .object({
      ids: z.array(Id).min(1).max(7),
      include: z.array(z.enum(SECTION_NAMES)).default(["ingredients"]),
      servings: z.number().positive().max(100).optional().describe("Uten: oppskriftens eget."),
    })
    .strict(),
  run(data, { ids, include, servings }) {
    const { recipeById, recipeFilters } = data;
    const unknown = ids.filter((id) => !recipeById.has(id));
    if (unknown.length > 0) {
      throw new ToolInputError(
        `Ukjente oppskrifter: ${unknown.join(", ")}. Bruk id-ene fra search_recipes.`,
      );
    }
    return ids.flatMap((id) => {
      const view = recipeById.get(id);
      if (view === undefined) return [];
      const note =
        [servingsNote(view), servingsContext(view)].filter((text) => text !== null).join(" ") ||
        null;
      const factor = scaleFor(data, view);
      const shown = shownQuantities(
        view,
        scaleFor(data, view, servings),
        recipeFilters.quantityMode,
      );
      return [
        {
          ...recipeSummary(view, factor),
          ...(note === null ? {} : { servingsNote: note }),
          source: view.source.title,
          ...(servings === undefined ? {} : { quantitiesFor: `${servings} porsjoner` }),
          ...Object.fromEntries(
            [...new Set(include)].map((section) => [
              section,
              SECTIONS[section](view, shown, factor),
            ]),
          ),
        },
      ];
    });
  },
});
