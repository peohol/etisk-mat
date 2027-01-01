import { personalPortionFactor, type RecipeFilterPreferences } from "@etisk-mat/domain";
import type { RecipeView } from "@/lib/recipe-data";

/* Hvor mye mat det skal lages, likt på oppskriftssiden, i matlagingen, oversikten, handlelista og for brukerens
   KI-agent (ADR 20270101-wq7m). Klientrygg. */

type ScalableRecipe = Pick<RecipeView, "servings" | "personalPortion">;

/** Kcal-målet brukeren vil ha i alle oppskrifter, eller `null`. */
export const defaultTargetKcal = (
  filters:
    Pick<RecipeFilterPreferences, "applyTargetKcalAsDefault" | "targetKcal"> | null | undefined,
): number | null => (filters?.applyTargetKcalAsDefault ? filters.targetKcal : null);

/** Ønsket mengde mat delt på oppskriftens egen. */
export const recipeScale = (
  { servings: own, personalPortion }: ScalableRecipe,
  servings: number,
  targetKcal: number | null | undefined,
): number => (servings / own) * personalPortionFactor(targetKcal, personalPortion);

/** Med to gjeldende siffer, som næring ellers. */
const about = (kcal: number) => `ca. ${Number(kcal.toPrecision(2))} kcal`;

/** Hva målet har gjort med porsjonen. `ownKcal` er energien i oppskriftens egen porsjon. */
export function targetExplanation(
  targetKcal: number,
  personalPortion: NonNullable<RecipeView["personalPortion"]>,
  ownKcal: number,
): string {
  const { covers, mealKcal, maxFactor } = personalPortion;
  const factor = personalPortionFactor(targetKcal, personalPortion);
  const dish = about(ownKcal * factor);
  if (covers === "del_av_maltidet")
    return `Målet gjelder et helt måltid. Denne retten er bare en del av det, så porsjonen ${factor === 1 ? "er uendret" : `følger størrelsen på måltidet og gir ${dish}`}.`;
  const meal = about(mealKcal * factor);
  const result =
    covers === "retten"
      ? `Porsjonen gir ${meal}.`
      : `Med tilbehøret gir måltidet ${meal}, og retten alene ${dish}.`;
  return factor === maxFactor && targetKcal > mealKcal * factor
    ? `${result} Mer enn dette ville blitt en uvanlig stor porsjon.`
    : result;
}
