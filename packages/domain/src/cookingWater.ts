import { z } from "zod";
import type { Recipe, RecipeIngredient } from "./recipe";
import { CLAUSE_START, isNegated, names, RINSES, sentencesOf, wordsOf } from "./stepText";

/**
 * Kokevann som helles av (#1121). Mengden står i ingredienslisten, men vannet er ikke en del av retten. Næring, klima
 * og vekten per porsjon regnes derfor uten det. Det som trekker inn i ris, pasta og linser, regnes heller ikke med:
 * tallene gjelder den tørre varen, som i resten av appen. Vann som blir igjen i en suppe eller gryte, telles.
 *
 * Koden leser stegene. Er det uklart om vannet helles av, er vekten ukjent, og en agent avgjør det.
 */
export const LineCookingWater = z
  .object({
    /** `poured_off`: helles av. `stays`: blir igjen i retten. `unclear`: må avgjøres. */
    use: z.enum(["poured_off", "stays", "unclear"]),
    /** Avgjort av en agent og kontrollert av en annen. Da leser ikke koden stegene på nytt. */
    decided: z.literal(true).optional(),
  })
  .strict()
  .refine(({ use, decided }) => (use === "unclear" ? !decided : use === "poured_off" || decided), {
    message: "Bare en avgjørelse kan si at vannet blir igjen, og den kan ikke være uklar.",
  });
export type LineCookingWater = z.infer<typeof LineCookingWater>;

/** Svaret en avgjørelse kan gi. */
export const DecidedCookingWater = z.enum(["poured_off", "stays"]);
export type DecidedCookingWater = z.infer<typeof DecidedCookingWater>;

export const COOKING_WATER_LABELS_NB: Readonly<Record<LineCookingWater["use"], string>> = {
  poured_off: "kokevannet helles av og regnes ikke med",
  stays: "vannet blir igjen i retten",
  unclear: "uklart om vannet helles av",
};

const WATER_NAME = /^(?:koke)?vann$/iu;
const WATER = /(?<!\p{L})(?:(?:koke|pasta)?vann(?:et)?|water)(?!\p{L})/iu;
/** Vann som ikke er mengden på linjen: til skylling, avkjøling og tining, nytt vann, eller litt å spe med. */
const OTHER_WATER =
  /(?<!\p{L})(?:(?:kaldt|iskaldt|rennende|nytt|friskt|lunkent|cold|ice|iced|running|fresh|new)[\s,]+(?:\p{L}+[\s,]+)?(?:vann|water)|isvann|(?:litt|noen\s+dråper|en\s+skvett)\s+(?:\p{L}+\s+)?vann|(?:a\s+)?(?:little|splash|few\s+drops|bit)\s+(?:of\s+)?(?:\p{L}+\s+)?water|ved behov|(?:if|as)\s+needed|spe[ds]?|thin)(?!\p{L})/iu;

const DRAINS = new RegExp(
  `(?<!\\p{L})(?:${[
    "drain(?:ed|ing|s)?|strain(?:ed|ing|s)?|colander|sieve|strainer",
    "(?:pour|tip)\\s+(?:off|out|away)|discard\\s+(?:the\\s+)?(?:\\p{L}+\\s+)?(?:water|liquid)",
    "sil(?:en|e|er|es|t|te)?|dørslag(?:et)?|avrenn(?:e|es)?|avrent|avsil(?:e|es|t|te)?",
    "(?:hell|tøm|renn|tapp|slå)(?:e|er|es|t|te)?\\s+(?:(?!over|på|i)\\p{L}+\\s+){0,2}(?:av|bort|ut|vekk|fra)",
  ].join("|")})(?!\\p{L})`,
  "giu",
);
/** «Hell resten av vannet over ertene» er å ha i vann. */
const ADDS_PART = /(?<!\p{L})av\s+(?:koke)?vannet\s+(?:over|på|i|oppi)(?!\p{L})/iu;
/** Bare noe av vannet helles av, eller noe av det brukes videre. */
const PARTLY =
  /(?<!\p{L})(?:(?:(?:resten|litt|noe|halvparten|mesteparten|det\s+meste)\s+av|overflødig|eventuelt|overskytende)\s+(?:\p{L}+\s+)?(?:vann|væske)|(?:excess|any\s+remaining|remaining|most\s+of|some\s+of|half)\s+(?:of\s+)?(?:the\s+)?(?:\p{L}+\s+)?(?:water|liquid)|(?:ta\s+vare|spar|behold|hold\s+av|reserver?|reserving|save|keep)(?!\p{L})[^.;]*(?:vann|væske|water|liquid))/iu;
const REUSED = /(?<!\p{L})(?:koke|pasta)vann(?:et)?|(?:cooking|pasta)\s+(?:water|liquid)/iu;
/** Det er væsken som skal brukes, og maten som siles fra. */
const LIQUID_DISH =
  /(?<!\p{L})(?:\p{L}*(?:kraft|suppe|buljong|saus|lake)(?:en)?|stock|broth|soup|sauce)(?!\p{L})/iu;
const NOT_THE_WATER =
  /(?<!\p{L})(?:\p{L}*fett(?:et)?|\p{L}*oljen?|fat|grease|oil|marinaden?|sjyen?|laken?|brine)(?!\p{L})/iu;
/** Maten løftes opp, og stegene sier ikke hva som skjer med vannet. */
const LIFTED_OUT =
  /(?<!\p{L})(?:hullsleiv|(?:ut|opp)\s+av\s+(?:koke)?vannet|slotted\s+spoon|(?:from|out\s+of)\s+the\s+water)(?!\p{L})/iu;
/** Steget handler om å tine noe, og vannet er ikke i maten. */
const THAWS = /(?<!\p{L})(?:thaw(?:ed|ing|s)?|defrost|tin(?:e|er|es|t))(?!\p{L})/iu;
const SOAKS = /(?<!\p{L})(?:bløtlegg|bløtlagt|legg\p{L}*\s+i\s+bløt|soak)/iu;

interface Clause {
  text: string;
  step: number;
  /** Linjene som er nevnt i leddet. */
  foods: readonly number[];
}

const drains = (text: string): boolean =>
  !ADDS_PART.test(text) && [...text.matchAll(DRAINS)].some(({ index }) => !isNegated(text, index));

const clausesOf = (steps: readonly string[], lineNames: readonly string[][]): Clause[] =>
  steps.flatMap((step, index) =>
    sentencesOf(step)
      .flatMap((sentence) => sentence.split(CLAUSE_START))
      .map((text) => ({
        text,
        step: index,
        foods: lineNames.flatMap((words, line) => (names(text, words) ? [line] : [])),
      })),
  );

type Reading = "poured_off" | "unclear" | "none";

/** Hva stegene sier om vannet på én linje. `related` er linjene i samme del av oppskriften når den er delt opp. */
function readSteps(
  steps: readonly string[],
  lineNames: readonly string[][],
  related: readonly number[] | undefined,
): Reading {
  const clauses = clausesOf(steps, lineNames);
  const foodsInStep = (step: number): Set<number> =>
    new Set(clauses.filter((clause) => clause.step === step).flatMap(({ foods }) => foods));
  /** Stedene der vannet på linjen kan være brukt. */
  const uses = clauses.flatMap(({ text, step }, at) => {
    if (!WATER.test(text) || OTHER_WATER.test(text) || RINSES.test(text) || drains(text)) return [];
    if (THAWS.test(steps[step]!)) return [];
    const foods = foodsInStep(step);
    return related === undefined || related.some((line) => foods.has(line))
      ? [{ at, foods, pouredOff: false }]
      : [];
  });
  let isUnclear = false;
  clauses.forEach(({ text, foods: named }, at) => {
    const isDrained = drains(text);
    if (!isDrained && !LIFTED_OUT.test(text)) return;
    const before = uses.filter((use) => use.at < at);
    const last = before.at(-1);
    if (last === undefined) {
      // «Kok linsene møre. Hell av vannet»: stegene sier ikke når vannet på linjen brukes.
      const isCookingWater = WATER.test(text) && !RINSES.test(text) && !SOAKS.test(text);
      const isSoaking = clauses.slice(0, at).some((clause) => SOAKS.test(clause.text));
      if (uses.length === 0 && related === undefined && isCookingWater && !isSoaking)
        isUnclear = true;
      return;
    }
    if (NOT_THE_WATER.test(text) && !WATER.test(text)) return;
    // «Hell linsene i en sil, og la dem renne av»: det siste leddet gjelder maten i det forrige.
    const mentioned = clauses.slice(last.at + 1, at).filter((clause) => clause.foods.length > 0);
    const foods = named.length > 0 || WATER.test(text) ? named : (mentioned.at(-1)?.foods ?? []);
    const cooked = before.filter((use) => foods.some((food) => use.foods.has(food)));
    if (foods.length > 0 && cooked.length === 0) return;
    if (!isDrained || PARTLY.test(text) || LIQUID_DISH.test(text)) {
      isUnclear = true;
      return;
    }
    for (const use of cooked.length > 0 ? cooked : [last]) use.pouredOff = true;
  });
  const pouredOff = uses.filter((use) => use.pouredOff);
  if (pouredOff.length > 0) {
    const first = pouredOff[0]!.at;
    const isKept = clauses
      .slice(first)
      .some(({ text }) => PARTLY.test(text) || (REUSED.test(text) && !drains(text)));
    if (isKept || pouredOff.length < uses.length) return "unclear";
  }
  return isUnclear ? "unclear" : pouredOff.length > 0 ? "poured_off" : "none";
}

/** Har linjen en mengde vann? */
const isMeasuredWater = (line: RecipeIngredient, name: string | undefined): boolean =>
  line.displayQuantity !== undefined && WATER_NAME.test(name?.split(",")[0]?.trim() ?? "");

/**
 * Oppskriften med `cookingWater` på linjene der vannet helles av, eller der det er uklart. Kildens steg og våre egne
 * leses hver for seg. Sier de ikke det samme, er det uklart. En avgjørelse på linjen beholdes, og merket regnes ellers
 * ut på nytt hver gang. Ren funksjon.
 */
export function withCookingWaterFromSteps(
  recipe: Recipe,
  sourceSteps: readonly string[],
  nameOf: (ingredientId: string) => string | undefined,
): Recipe {
  const isWater = recipe.ingredients.map((line) =>
    isMeasuredWater(line, nameOf(line.ingredientId)),
  );
  if (!isWater.includes(true) && recipe.ingredients.every((line) => !line.cookingWater))
    return recipe;
  const lineNames = recipe.ingredients.map(({ ingredientId, sourceLines = [] }) => {
    const name = nameOf(ingredientId) ?? "";
    return WATER_NAME.test(name) ? [] : wordsOf([...sourceLines, name].join(" "));
  });
  const ownSteps =
    recipe.steps.length > 0 ? recipe.steps : [...recipe.preparationSteps, ...recipe.cookingSteps];
  const readings = (position: number): Reading => {
    const { section } = recipe.ingredients[position]!;
    const related =
      section === undefined
        ? undefined
        : recipe.ingredients.flatMap((line, index) =>
            line.section === section && !isWater[index] ? [index] : [],
          );
    const found = [ownSteps, sourceSteps].flatMap((steps) =>
      steps.length > 0 ? [readSteps(steps, lineNames, related)] : [],
    );
    return found.every((reading) => reading === found[0]) ? (found[0] ?? "none") : "unclear";
  };
  return {
    ...recipe,
    ingredients: recipe.ingredients.map(({ cookingWater, ...line }, position) => {
      if (!isWater[position]) return line;
      if (cookingWater?.decided) return { ...line, cookingWater };
      const use = readings(position);
      return use === "none" ? line : { ...line, cookingWater: { use } };
    }),
  };
}
