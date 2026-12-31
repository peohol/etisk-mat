import type { ShownQuantities } from "@/lib/practical-quantities";
import type { RecipeView } from "@/lib/recipe-data";

// Næring, miljø og pris følger mengdene leseren faktisk måler opp, ikke de nøyaktig skalerte. Hver linje har en faktor
// (`ShownLine.eatenFactor`, og `factor` for prisen) som sier hvor mye mer eller mindre det er. Per porsjon:
//   verdi = (energiskala / antall_porsjoner) × Σ_linje (linjebidrag_ved_oppskriftens_base × faktor_linje)

/**
 * Korrigert per-porsjon-verdi for én indikator, gitt hver linjes BASE-bidrag (hele oppskriften ved
 * dens egen porsjons-/energibase) og linjens faktor. `energyScale` justerer for kcal-mål
 * (større/mindre porsjon), `baseServings` er oppskriftens standard antall porsjoner.
 */
export function correctedPerServing(
  baseContributionByLine: readonly (number | undefined)[],
  factorByLine: readonly number[],
  energyScale: number,
  baseServings: number,
): number {
  if (!(baseServings > 0)) return 0;
  let total = 0;
  for (let i = 0; i < baseContributionByLine.length; i++) {
    const contribution = baseContributionByLine[i];
    if (contribution === undefined) continue;
    total += contribution * (factorByLine[i] ?? 1);
  }
  return (energyScale / baseServings) * total;
}

/**
 * En verdi per porsjon for mengdene leseren måler opp. `energyScale` er større enn 1 når porsjonen er gjort større. Næring
 * og miljø gjelder det som spises, og prisen alt som brukes, også egget som blir igjen i skålen.
 */
export const shownPerServing = (
  recipe: Pick<RecipeView, "ingredientContributions" | "servings">,
  shown: Pick<ShownQuantities, "lines">,
  pick: (contribution: RecipeView["ingredientContributions"][number]) => number | undefined,
  energyScale = 1,
  basis: "eatenFactor" | "factor" = "eatenFactor",
): number =>
  correctedPerServing(
    recipe.ingredientContributions.map(pick),
    shown.lines.map((line) => line[basis]),
    energyScale,
    recipe.servings,
  );

/**
 * Hvor mye en verdi per 100 g endrer seg når linjene ikke skaleres helt likt: endringen i verdien delt på endringen i
 * vekten. 1 når alle linjene har samme faktor, eller når retten ikke har verdien.
 */
export function per100gFactor(
  baseContributionByLine: readonly (number | undefined)[],
  baseGramsByLine: readonly (number | undefined)[],
  factorByLine: readonly number[],
): number {
  const change = (values: readonly (number | undefined)[]) => {
    const total = correctedPerServing(values, [], 1, 1);
    return total > 0 ? correctedPerServing(values, factorByLine, 1, 1) / total : 1;
  };
  return change(baseContributionByLine) / change(baseGramsByLine);
}
