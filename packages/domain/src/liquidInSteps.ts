import { statesContainerWeight } from "./edibleWeight";
import type { Recipe, RecipeIngredient } from "./recipe";
import { CLAUSE_START, isNegated, names, RINSES, sentencesOf, wordsOf } from "./stepText";

/**
 * Sier fremgangsmåten at væsken i boksen helles av, eller at varen skylles, selv om ingredienslinjen ikke nevner
 * det (#1078)? Da gjelder vekten på boksen trolig også væsken, og andelen må avgjøres som når kildelinjen selv
 * sier «drained» (#910). Koden reiser bare spørsmålet; er vekten uten væske, svarer agenten det.
 *
 * Er ordlyden uklar, spør koden heller én gang for mye. Unntaket er tomat og kokosmelk, der væsken normalt er
 * med i retten: de må være det eneste som nevnes sammen med avrenningen.
 */

const REMOVES_LIQUID = new RegExp(
  `(?<![\\p{L}])(?:${[
    "drain(?:ed|ing|s)?|rins(?:e|ed|es|ing)|strain(?:ed|ing)?",
    "(?:pour|tip)\\s+(?:off|out|away)|discard\\s+(?:the\\s+)?(?:liquid|brine)",
    "skyll(?:e|er|es|et|ede|te|t)?|avrenn(?:e|es)?|avrent|avsil(?:e|es|t|te)?",
    "(?:hell|tøm|sil|renn|tapp|slå)(?:e|er|es|t|te)?\\s+(?:(?:\\p{L}+\\s+){0,2})?(?:av|bort|ut|vekk|fra)",
  ].join("|")})(?![\\p{L}])`,
  "giu",
);
const removesLiquid = (text: string): boolean =>
  [...text.matchAll(REMOVES_LIQUID)].some(({ index }) => !isNegated(text, index));

/** Væsken som helles av, er kokevann eller fett, ikke laken i boksen. */
const OTHER_LIQUID =
  /(?<!\p{L})(?:(?:koke)?vann(?:et)?|water|fett(?:et)?|fat|grease|oljen?|oil)(?!\p{L})/iu;
/** Leddet gjelder boksene uten å nevne varen: «Drain the cans», «Hell av laken». */
const CONTAINER_LIQUID =
  /(?<!\p{L})(?:cans?|tins?|jars?|brine|boks(?:en|er|ene)?|laken?)(?!\p{L})/iu;

/** Væsken brukes vanligvis i retten. */
const LIQUID_IS_USED = /tomat|(?:coconut|kokos)/iu;
/** Kildelinjen sier selv at væsken er med. «In juice» sier bare hva varen ligger i. */
const KEEPS_LIQUID =
  /(?<!\p{L})(?:undrained|(?:not|ikke)\s+(?:drained|avrent)|(?:with|including|med|inkludert)\s+(?:\p{L}+\s+)?(?:juices?|liquid|væsken?|laken?|saften?))(?!\p{L})/iu;

/** Ingredienslinjene (posisjonene) avrenningen i ett steg gjelder. */
function drainedInStep(step: string, lineNames: readonly string[][]): number[] {
  const sentences = sentencesOf(step);
  const namedIn = (text: string): number[] =>
    lineNames.flatMap((words, position) => (names(text, words) ? [position] : []));
  return sentences.flatMap((sentence, index) => {
    const clauses = sentence.split(CLAUSE_START);
    return clauses.flatMap((clause, clauseIndex) => {
      if (!removesLiquid(clause)) return [];
      const named = namedIn(clause);
      if (named.length > 0) return named;
      if (OTHER_LIQUID.test(clause) && !RINSES.test(clause)) return [];
      if (CONTAINER_LIQUID.test(clause)) return lineNames.map((_, position) => position);
      // «Skyll dem godt»: varen er nevnt før eller etter i setningen, eller i setningen foran.
      const nearby = [
        clauses.slice(0, clauseIndex).join(" "),
        clauses.slice(clauseIndex + 1).join(" "),
        sentences[index - 1] ?? "",
      ];
      return nearby.map(namedIn).find((positions) => positions.length > 0) ?? [];
    });
  });
}

/** Nevner avrenningen i et steg bare denne linjen? */
const isOnlyOneDrained = (
  position: number,
  steps: readonly string[],
  lineNames: readonly string[][],
): boolean =>
  steps.some((step) => {
    const clauses = sentencesOf(step).flatMap((sentence) => sentence.split(CLAUSE_START));
    return clauses.some(
      (clause) =>
        removesLiquid(clause) &&
        lineNames.every((words, other) => names(clause, words) === (other === position)),
    );
  });

/**
 * Oppskriften med `weightWithLiquid` på linjene der fremgangsmåten viser at vekten på boksen er med væsken.
 * `sourceSteps` er kildens egne steg; oppskriftens steg leses også. `nameOf` er navnet på ingrediensen, siden
 * kildelinjen kan være engelsk og stegene norske. Merket regnes ut på nytt hver gang, så det følger stegene.
 * Notatet på linjen leses ikke: det har modellen skrevet. Ren funksjon.
 */
export function withLiquidFromSteps(
  recipe: Recipe,
  sourceSteps: readonly string[],
  nameOf: (ingredientId: string) => string | undefined,
): Recipe {
  const isCandidate = ({ sourceLines = [] }: RecipeIngredient): boolean =>
    sourceLines.some((text) => statesContainerWeight(text) && !KEEPS_LIQUID.test(text));
  const lineNames = recipe.ingredients.map(({ ingredientId, sourceLines = [] }) =>
    wordsOf([...sourceLines, nameOf(ingredientId) ?? ""].join(" ")),
  );
  const steps = [
    ...sourceSteps,
    ...recipe.preparationSteps,
    ...recipe.cookingSteps,
    ...recipe.steps,
  ];
  const drained = new Set(steps.flatMap((step) => drainedInStep(step, lineNames)));
  return {
    ...recipe,
    ingredients: recipe.ingredients.map(({ weightWithLiquid: _previous, ...line }, position) => {
      const usesLiquid = LIQUID_IS_USED.test([...lineNames[position]!].join(" "));
      const isDrained =
        isCandidate(line) &&
        (usesLiquid ? isOnlyOneDrained(position, steps, lineNames) : drained.has(position));
      return isDrained ? { ...line, weightWithLiquid: true as const } : line;
    }),
  };
}
