import { statesContainerWeight } from "./edibleWeight";
import type { Recipe, RecipeIngredient } from "./recipe";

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
/** Skylles varen, er vannet i setningen skyllevann. */
const RINSES = /(?<!\p{L})(?:rins(?:e|ed|es|ing)|skyll(?:e|er|es|et|ede|te|t)?)(?!\p{L})/iu;
const NEGATED = /(?<!\p{L})(?:not|never|without|ikke|uten)\s+(?:\p{L}+\s+){0,2}$|n['’]t\s+$/iu;

const removesLiquid = (text: string): boolean =>
  [...text.matchAll(REMOVES_LIQUID)].some(({ index }) => !NEGATED.test(text.slice(0, index)));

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

const STEP_VERB = [
  "add|stir|mix|cook|heat|bring|simmer|boil|place|put|serve|chop|slice|cut|drain|rinse|strain|combine|toss",
  "return|reduce|season|blend|mash|fry|sauté|saute|transfer|cover|let|fold|top|garnish|preheat|warm",
  "ha|tilsett|rør|kok|varm|stek|fres|hell|legg|bland|la|server|kutt|hakk|skjær|skyll|mos|smak|krydre|ta|dekk",
  "fordel|vend|sett|skru|sil|tøm|finhakk|småkok|topp|press",
].join("|");
const JOINS = "and|then|og|så|deretter";
/** Setningen deles bare foran et nytt gjøremål, så «skyll bønnene, maisen og ertene» blir ett ledd. */
const CLAUSE_START = new RegExp(
  `(?:[,;:]\\s*(?:(?:${JOINS})\\s+)*|\\s+(?:(?:${JOINS})\\s+)+)(?=(?:${STEP_VERB})(?![\\p{L}]))`,
  "iu",
);
const sentencesOf = (step: string): string[] => step.split(/(?<=[.!?])\s+|\n+/u).filter(Boolean);

/** Ord i en kildelinje som ikke navngir varen. */
const NOT_A_NAME = new Set(
  (
    "can cans canned tin tins jar jars boks boksen bokser glass ounce ounces gram grams pound pounds " +
    "small medium large whole cooked fresh dried low sodium reduced salt free added about each and the with from " +
    "drained rinsed chopped diced sliced crushed package " +
    "liten stor store små middels hel hele hermetisk hermetiske ferdig kokt kokte uten med eller fra avrent skylt " +
    "black white red green yellow brown svart svarte hvit hvite rød røde grønn grønne gul gule brun brune"
  ).split(" "),
);
const wordsOf = (text: string): string[] =>
  (text.toLowerCase().match(/\p{L}{3,}/gu) ?? []).filter((word) => !NOT_A_NAME.has(word));

const ENDING = "(?:ene|ne|er|en|et|es|a|e|n|r|s)";
/** Ordet slik det står, og uten bøyningsendelsen. */
const formsOf = (word: string): string[] => {
  const stem = word.replace(new RegExp(`${ENDING}$`, "u"), "");
  return stem.length >= 3 ? [word, stem] : [word];
};
const isLastPartOf = (part: string, word: string): boolean =>
  part === word || (part.length >= 4 && word.endsWith(part));
/** Samme vare uten bøyning, også som siste ledd i et sammensatt ord: «bønnene» og «kidneybønner». */
const sameWord = (a: string, b: string): boolean =>
  formsOf(a).some((x) => formsOf(b).some((y) => isLastPartOf(x, y) || isLastPartOf(y, x)));
const names = (text: string, nameWords: readonly string[]): boolean =>
  wordsOf(text).some((word) => nameWords.some((name) => sameWord(name, word)));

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
