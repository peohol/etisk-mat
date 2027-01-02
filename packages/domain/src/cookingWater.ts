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
/** Salt i kokevannet er ikke maten som kokes. */
const SALT = /^(?:\p{L}*salt)(?!\p{L})/iu;
const WATER = /(?<!\p{L})(?:(?:koke|pasta)?vann(?:et)?|water)(?!\p{L})/iu;
/** Vann som ikke er mengden på linjen: til skylling, avkjøling og tining, nytt vann, eller litt å spe med. */
const OTHER_WATER =
  /(?<!\p{L})(?:(?:kaldt|iskaldt|rennende|nytt|friskt|lunkent|cold|ice|iced|running|fresh|new)[\s,]+(?:\p{L}+[\s,]+)?(?:vann|water)|isvann|(?:litt|noen\s+dråper|en\s+skvett)\s+(?:\p{L}+\s+)?vann|(?:a\s+)?(?:little|splash|few\s+drops|bit)\s+(?:of\s+)?(?:\p{L}+\s+)?water|ved behov|(?:if|as)\s+needed|spe[ds]?|thin)(?!\p{L})/iu;

/** Ord for at maten eller vannet skilles fra hverandre. Alene sier de ikke at vannet kastes. */
const DRAINS = new RegExp(
  `(?<!\\p{L})(?:${[
    "drain(?:ed|ing|s)?|strain(?:ed|ing|s)?|colander|sieve|strainer|pour\\s+(?:off|away)|discard\\s+(?:the\\s+)?(?:\\p{L}+\\s+)?(?:water|liquid)",
    "sil(?:en|e|er|es|t|te)?|dørslag(?:et)?|avrenn(?:e|es)?|avrent|avsil(?:e|es|t|te)?",
    "renn(?:e|er|es)?\\s+(?:\\p{L}+\\s+)?av|hell(?:e|er|es|t|te)?\\s+av",
  ].join("|")})(?!\\p{L})`,
  "giu",
);
/** «De avrente linsene» er en omtale av maten, ikke en ny avrenning. */
const DRAINED_FOOD = /(?<!\p{L})(?:drained|strained|avrente?|silte)\s+(?=\p{L})/giu;
/** «Hell vannet ut» er å helle av, men «hell røren ut i formen» er det ikke. Derfor bare når vannet er nevnt. */
const POURS_OUT =
  /(?<!\p{L})(?:(?:hell|tøm|tapp|slå)(?:e|er|es|t|te)?\s+(?:(?!over|på|i)\p{L}+\s+){0,2}(?:av|bort|ut|vekk|fra)|(?:pour|tip)\s+(?:\p{L}+\s+){0,2}out)(?!\p{L})/giu;
/** «Hell resten av vannet over ertene» er å ha i vann. */
const ADDS_PART = /(?<!\p{L})av\s+(?:koke)?vannet\s+(?:over|på|i|oppi)(?!\p{L})/iu;
/** Siles noe, kan det være saften eller kraften som skal brukes. «Hell linsene i en sil» er avrenning. */
const STRAINS_FOOD =
  /(?<!\p{L})(?:strain(?:ed|ing|s)?|(?<!(?:en|i)\s+(?:\p{L}+\s+)?)(?:av)?sil(?:e|er|es|t|te)?)(?!\p{L})/iu;
/** Væske som brukes videre, eller en rett der vannet er en del av maten. */
const KEPT_LIQUID =
  /(?<!\p{L})(?:\p{L}*væsken?|\p{L}*kraften?|\p{L}*buljongen?|\p{L}*suppen?|\p{L}*sjyen?|(?:koke|pasta)vann(?:et)?|reduser\p{L}*|kok\p{L}*\s+(?:\p{L}+\s+)?inn|liquids?|stock|broth|soup|juices|reduc(?:e|ed|ing)|(?:cooking|pasta)\s+water)(?!\p{L})/iu;
/** «Ta vare på litt vann»: noe av vannet skal brukes videre. */
const SAVES_LIQUID =
  /(?<!\p{L})(?:ta\s+vare|spar|behold|hold\s+av|reserv\p{L}*|save|keep|set\s+aside|sett\s+til\s+side)(?!\p{L})[^.;]*(?:vann|væske|water|liquid)/iu;
/** Det som helles ut, er deig, røre eller grøt. */
const MIXTURE =
  /(?<!\p{L})(?:\p{L}*deig(?:en)?|\p{L}*røren?|\p{L}*grøten?|dough|batter|porridge)(?!\p{L})/iu;
/** Vannet blandes inn i noe, og er ikke kokevann. */
const MIXES_IN =
  /(?<!\p{L})(?:bland\p{L}*|rør(?:e|es|er)?\s+(?:\p{L}+\s+)?(?:ut|sammen)|elt\p{L}*|pisk\p{L}*|løs\p{L}*\s+opp|mix\p{L}*|whisk\p{L}*|knead\p{L}*|dissolv\p{L}*|combine\p{L}*)(?!\p{L})/iu;
const COOKS =
  /(?<!\p{L})(?:(?:små|for)?kok(?:e|es|er|t|te)?|trekke?|forvell\p{L}*|blansjer\p{L}*|posjer\p{L}*|boil\p{L}*|simmer\p{L}*|cook(?:ed|ing|s)?|blanch\p{L}*|poach\p{L}*)(?!\p{L})/iu;
const NOT_THE_WATER =
  /(?<!\p{L})(?:\p{L}*fett(?:et)?|\p{L}*oljen?|fat|grease|oil|marinaden?)(?!\p{L})/iu;
/** Maten havner i gryten. */
const GOES_IN = /(?<!\p{L})(?:ha|tilsett|legg|add|put|place)(?!\p{L})/iu;
/** Maten løftes opp, og stegene sier ikke hva som skjer med vannet. */
const LIFTED_OUT =
  /(?<!\p{L})(?:hullsleiv|(?:ut|opp)\s+av\s+(?:koke)?vannet|slotted\s+spoon|(?:from|out\s+of)\s+the\s+water)(?!\p{L})/iu;
/** Steget handler om å tine noe, og vannet er ikke i maten. */
const THAWS = /(?<!\p{L})(?:thaw(?:ed|ing|s)?|defrost|tin(?:e|er|es|t))(?!\p{L})/iu;
const SOAKS = /(?<!\p{L})(?:bløtlegg|bløtlagt|legg\p{L}*\s+i\s+bløt|soak)/iu;

/**
 * Ordene en setning om avrenning kan ha ved siden av maten. Står det noe annet der («saften», «press», «reserving»),
 * kan det være væsken som skal brukes, og da er det uklart.
 */
const DRAINING_WORDS = new Set(
  (
    "hell helle helles tøm tømme tapp slå sil silen siles dørslag dørslaget finmasket stor stort avrenn avrenne renne " +
    "renner dem den det dette disse seg godt helt alt alle bort vekk vannet vann kokevannet deretter til slutt straks " +
    "umiddelbart når møre mør ferdige kald kalde avkjøles avkjøl bli blir tørr tørre damp dampe minutt minutter noen mens " +
    "place put transfer allow drain strain pour off out away discard water cooking colander sieve strainer fine mesh " +
    "large into well thoroughly completely immediately then them until tender done once when let cool dry minutes"
  ).split(" "),
);

interface Clause {
  text: string;
  step: number;
  sentence: number;
  /** Linjene som er nevnt i leddet. */
  foods: readonly number[];
}

const occurs = (pattern: RegExp, text: string): boolean =>
  [...text.matchAll(pattern)].some(({ index }) => !isNegated(text, index));
const drains = (text: string): boolean =>
  !ADDS_PART.test(text) && (occurs(DRAINS, text) || (WATER.test(text) && occurs(POURS_OUT, text)));

function clausesOf(steps: readonly string[], lineNames: readonly string[][]): Clause[] {
  let sentence = 0;
  return steps.flatMap((step, index) =>
    sentencesOf(step).flatMap((text) => {
      sentence += 1;
      return text.split(CLAUSE_START).map((clause) => ({
        text: clause,
        step: index,
        sentence,
        foods: lineNames.flatMap((words, line) => (names(clause, words) ? [line] : [])),
      }));
    }),
  );
}

/** Kokes maten, eller legges den i noe? */
const goesIn = ({ text }: Clause): boolean =>
  !drains(text) && !RINSES.test(text) && (COOKS.test(text) || GOES_IN.test(text));

type Reading = "poured_off" | "unclear" | "none";

/**
 * Hva stegene sier om vannet på én linje. `related` er linjene i samme del av oppskriften når den er delt opp.
 *
 * Vannet regnes bare som helt av når teksten sier det: maten ble kokt i dette vannet, vannet helles av eller maten
 * renner av rett etterpå, og ingen væske er nevnt senere. Kan avrenningen gjelde vannet uten at alt dette stemmer, er
 * det uklart. Et spørsmål for mye koster lite, men vann som forsvinner i det stille, gir gale tall.
 */
function readSteps(
  steps: readonly string[],
  lineNames: readonly string[][],
  related: readonly number[] | undefined,
): Reading {
  const clauses = clausesOf(steps, lineNames);
  const foodsIn = (matches: (clause: Clause) => boolean): Set<number> =>
    new Set(clauses.filter(matches).flatMap(({ foods }) => foods));
  /** Stedene der vannet på linjen kan være brukt, og maten som er i det. */
  const uses = clauses.flatMap(({ text, step, sentence, foods: named }, at) => {
    if (!WATER.test(text) || OTHER_WATER.test(text) || RINSES.test(text) || drains(text)) return [];
    if (THAWS.test(steps[step]!)) return [];
    const inStep = foodsIn((clause) => clause.step === step);
    if (related !== undefined && !related.some((line) => inStep.has(line))) return [];
    // «Ha linsene i en kjele, og hell på vann»: maten står i leddet foran. «Kok opp vannet. Ha i pastaen»: den kommer
    // i neste ledd som nevner noen.
    const hasFood = (clause: Clause): boolean => clause.foods.length > 0;
    const previous = clauses.slice(0, at).filter(hasFood).at(-1);
    const next = clauses.slice(at + 1).find(hasFood);
    const nearest =
      previous?.sentence === sentence
        ? previous
        : next !== undefined && COOKS.test(text) && goesIn(next)
          ? next
          : undefined;
    const foods = new Set<number>(named.length > 0 ? named : nearest?.foods);
    return [{ at, step, sentence, foods }];
  });

  const readDraining = ({ text, sentence, foods }: Clause, at: number): Reading => {
    const isDrained = drains(text);
    if ((!isDrained && !LIFTED_OUT.test(text)) || THAWS.test(text)) return "none";
    const mentionsWater = WATER.test(text);
    const before = uses.filter((use) => use.at < at);
    const last = before.at(-1);
    if (last === undefined) {
      // «Kok linsene møre. Hell av vannet»: stegene sier ikke når vannet på linjen brukes.
      const isCookingWater = mentionsWater && !RINSES.test(text) && !SOAKS.test(text);
      const isSoaking = clauses.slice(0, at).some((clause) => SOAKS.test(clause.text));
      const isUnplaced = uses.length === 0 && related === undefined;
      return isUnplaced && isCookingWater && !isSoaking ? "unclear" : "none";
    }
    if (!mentionsWater && (NOT_THE_WATER.test(text) || MIXTURE.test(text))) return "none";
    const since = clauses.slice(last.at + 1, at);
    const isIn = (food: number): boolean => before.some((use) => use.foods.has(food));
    /** Maten kan være lagt i det samme vannet like før eller etter. */
    const isNear = (food: number): boolean =>
      clauses.some(
        (clause, index) =>
          index < at && clause.step >= last.step && clause.foods.includes(food) && goesIn(clause),
      );
    // «Åpne tunfisken, og hell av væsken»: det siste leddet gjelder maten i det forrige.
    const sameSentence = since.filter((clause) => clause.sentence === sentence);
    const named =
      foods.length > 0 || mentionsWater
        ? foods
        : (sameSentence.filter((clause) => clause.foods.length > 0).at(-1)?.foods ?? []);
    // «Renn av tunfisken»: maten har ikke vært i vannet.
    if (named.length > 0 && !named.some((food) => isIn(food) || isNear(food))) return "none";
    const isCookedHere =
      before.every(
        (use) => use.foods.size > 0 && [...use.foods].some((food) => last.foods.has(food)),
      ) && [...named, ...since.flatMap(({ foods }) => foods)].every((food) => last.foods.has(food));
    const between = clauses.filter(
      (clause, index) => clause.sentence >= before[0]!.sentence && index < at,
    );
    const isCookingWater =
      between.some((clause) => COOKS.test(clause.text)) &&
      !between.some((clause) => MIXES_IN.test(clause.text) || MIXTURE.test(clause.text));
    const foodWords = named.flatMap((food) => lineNames[food]!);
    const isPlain = wordsOf(text).every(
      (word) => DRAINING_WORDS.has(word) || names(word, foodWords),
    );
    const saysPouredOff = isDrained && isPlain && (mentionsWater || !STRAINS_FOOD.test(text));
    return isCookedHere && isCookingWater && saysPouredOff ? "poured_off" : "unclear";
  };

  const all = clauses.map(readDraining);
  const first = all.indexOf("poured_off");
  const readings = all.map((reading, at): Reading => {
    const isMention =
      first !== -1 && at > first && !drains(clauses[at]!.text.replaceAll(DRAINED_FOOD, ""));
    return reading === "unclear" && isMention && !LIFTED_OUT.test(clauses[at]!.text)
      ? "none"
      : reading;
  });
  if (readings.includes("unclear")) return "unclear";
  if (first === -1) return "none";
  const isKept = clauses.some(
    ({ text }, at) =>
      at > uses[0]!.at &&
      readings[at] === "none" &&
      (KEPT_LIQUID.test(text) ||
        SAVES_LIQUID.test(text) ||
        (at > first && WATER.test(text) && !OTHER_WATER.test(text) && !RINSES.test(text))),
  );
  return isKept ? "unclear" : "poured_off";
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
    return WATER_NAME.test(name) || SALT.test(name)
      ? []
      : wordsOf([...sourceLines, name].join(" "));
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
    if (!found.every((reading) => reading === found[0])) return "unclear";
    // I en suppe er vannet som regel en del av maten.
    return found[0] === "poured_off" && KEPT_LIQUID.test(recipe.title)
      ? "unclear"
      : (found[0] ?? "none");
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
