/**
 * Lesing av stegene i en oppskrift: setninger, ledd og hvilke ingredienser de nevner. Felles for reglene om laken i
 * bokser (`liquidInSteps.ts`) og kokevann (`cookingWater.ts`). Internt i pakken; eksporteres ikke fra `index.ts`.
 */

/** Skylles varen, er vannet i setningen skyllevann. */
export const RINSES = /(?<!\p{L})(?:rins(?:e|ed|es|ing)|skyll(?:e|er|es|et|ede|te|t)?)(?!\p{L})/iu;
const NEGATED = /(?<!\p{L})(?:not|never|without|ikke|uten)\s+(?:\p{L}+\s+){0,2}$|n['’]t\s+$/iu;
/** Står det «ikke» eller «uten» rett foran ordet som begynner på `index`? */
export const isNegated = (text: string, index: number): boolean =>
  NEGATED.test(text.slice(0, index));

const STEP_VERB = [
  "add|stir|mix|cook|heat|bring|simmer|boil|place|put|serve|chop|slice|cut|drain|rinse|strain|combine|toss",
  "return|reduce|season|blend|mash|fry|sauté|saute|transfer|cover|let|fold|top|garnish|preheat|warm",
  "ha|tilsett|rør|kok|varm|stek|fres|hell|legg|bland|la|server|kutt|hakk|skjær|skyll|mos|smak|krydre|ta|dekk",
  "fordel|vend|sett|skru|sil|tøm|finhakk|småkok|topp|press",
].join("|");
const JOINS = "and|then|og|så|deretter";
/** Setningen deles bare foran et nytt gjøremål, så «skyll bønnene, maisen og ertene» blir ett ledd. */
export const CLAUSE_START = new RegExp(
  `(?:[,;:]\\s*(?:(?:${JOINS})\\s+)*|\\s+(?:(?:${JOINS})\\s+)+)(?=(?:${STEP_VERB})(?![\\p{L}]))`,
  "iu",
);
export const sentencesOf = (step: string): string[] =>
  step.split(/(?<=[.!?])\s+|\n+/u).filter(Boolean);

/** Ord i en kildelinje som ikke navngir varen. */
const NOT_A_NAME = new Set(
  (
    "can cans canned tin tins jar jars boks boksen bokser glass ounce ounces gram grams pound pounds " +
    "small medium large whole cooked fresh dried low sodium reduced salt free added about each and the with from " +
    "drained rinsed chopped diced sliced crushed package " +
    "cup cups tablespoon tablespoons teaspoon teaspoons tbsp tsp pint pints quart quarts kopp kopper " +
    "liten stor store små middels hel hele hermetisk hermetiske ferdig kokt kokte uten med eller fra avrent skylt " +
    "black white red green yellow brown svart svarte hvit hvite rød røde grønn grønne gul gule brun brune"
  ).split(" "),
);
export const wordsOf = (text: string): string[] =>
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
export const names = (text: string, nameWords: readonly string[]): boolean =>
  wordsOf(text).some((word) => nameWords.some((name) => sameWord(name, word)));
