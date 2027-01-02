import type { Ingredient, Recipe } from "@etisk-mat/domain";
import { resolveRecipeMassLines, type RecipeMassLines, type UnresolvedMassLine } from "./mass";
import { buildEffectiveRecipe, type FlattenContext } from "./subRecipeFlatten";

/**
 * Linjer som skulle hatt vekt, men som ikke kan regnes om til gram (#582, ADR 0190 pkt. 4). De faller
 * ut av skårene, så de skal navngis i forbeholdene, holde publisering tilbake og bli en sak i agentkøen.
 * Regelen for hva som teller, står bare her.
 */

/** Skal linjen hatt vekt? «Etter smak»-linjer (ADR 0184) skal ikke det. */
export function needsWeight(line: Pick<UnresolvedMassLine, "reason">): boolean {
  return line.reason !== "unspecified_quantity";
}

export interface UnresolvedWeightLineRef extends UnresolvedMassLine {
  /** Indeksen i oppskriftens egne `ingredients`. For en råvare i en underoppskrift: foreldrelinjen. */
  linePosition: number;
  /** Underoppskriften råvaren står i, når det er der vekten mangler (#748). */
  subRecipeId?: string;
}

/**
 * Linjene uten beregnbar vekt, med posisjon. Underoppskrifter flates ut først, som i skåringen. Mangler
 * en råvare i underoppskriften vekt, er det den som navngis, ikke linjen i hovedoppskriften.
 */
export function unresolvedWeightLines(
  recipe: Recipe,
  context: FlattenContext,
): UnresolvedWeightLineRef[] {
  const { effectiveRecipe, lineOrigins, missingWithinSubRecipe } = buildEffectiveRecipe(
    recipe,
    context,
  );
  return effectiveRecipe.ingredients.flatMap((line, index) => {
    const linePosition = lineOrigins[index] ?? index;
    const parent = recipe.ingredients[linePosition];
    const within = missingWithinSubRecipe.get(linePosition);
    const subRecipeId = within !== undefined || line !== parent ? parent?.subRecipeId : undefined;
    const unresolved =
      within ??
      resolveRecipeMassLines({ ...effectiveRecipe, ingredients: [line] }, context.ingredientsById)
        .unresolvedMassLines;
    return unresolved.filter(needsWeight).map((item) => ({
      ...item,
      linePosition,
      ...(subRecipeId !== undefined ? { subRecipeId } : {}),
    }));
  });
}

/**
 * Forbeholdene i en skår for linjene som ikke er med: hvilke ingredienser det gjelder, og om det er
 * vekten, mengden eller ingrediensen selv som mangler. Manglende næringstall er noe annet og meldes av
 * den enkelte skåren.
 */
export function missingMassCaveats(
  { unresolvedMassLines }: Pick<RecipeMassLines, "unresolvedMassLines">,
  ingredientsById: ReadonlyMap<string, Ingredient>,
): string[] {
  const names = (matches: (line: UnresolvedMassLine) => boolean) => [
    ...new Set(
      unresolvedMassLines
        .filter(matches)
        .map((line) => ingredientsById.get(line.ingredientId)?.canonicalName ?? line.ingredientId),
    ),
  ];
  const isUnknown = (line: UnresolvedMassLine) => line.reason === "missing_ingredient";
  const groups: [string, string[]][] = [
    [
      "Ikke med i skåren fordi vekten mangler",
      names((line) => needsWeight(line) && !isUnknown(line) && line.uncounted === undefined),
    ],
    ["Ikke med i skåren fordi ingrediensen er ukjent", names(isUnknown)],
    ["Uten mengde i oppskriften, og derfor ikke med i skåren", names((line) => !needsWeight(line))],
    [
      "Hele krydder som tas ut før servering, er ikke med i skåren",
      names((line) => line.uncounted === "whole_spice"),
    ],
    [
      "Urter oppgitt i blader er ikke med i skåren",
      names((line) => line.uncounted === "herb_leaves"),
    ],
    [
      "Krydder oppgitt i kvister eller tråder er ikke med i skåren",
      names((line) => line.uncounted === "herb_sprigs" || line.uncounted === "spice_threads"),
    ],
  ];
  return groups
    .filter(([, affected]) => affected.length > 0)
    .map(([label, affected]) => `${label}: ${affected.join(", ")}.`);
}
