import { z } from "zod";
import type { Ingredient } from "./ingredient";
import { hasPackageWeightNote } from "./packageWeightNote";
import type { RecipeIngredient } from "./recipe";

/**
 * Vekt oppgitt med bein eller skall (issue #868). Næring, klima, dyrevelferd og etikk regnes av det som
 * spises, så en slik vekt ganges med matvarens spiselige andel fra Matvaretabellen. Prisen regnes av
 * vekten man kjøper. Regelen står bare her, og alle beregninger bruker den gjennom massen til linjen.
 */

/**
 * Avgjørelsen om vekten på linjen, foreslått av én agent og kontrollert av en annen. `fraction` er andelen
 * av den oppgitte vekten som spises; 1 betyr at alt spises.
 */
export const LineEdibleWeight = z
  .object({
    fraction: z.number().positive().max(1),
    /** Matvaren i Matvaretabellen andelen er hentet fra. */
    foodId: z.string().min(1).optional(),
  })
  .strict();
export type LineEdibleWeight = z.infer<typeof LineEdibleWeight>;

/**
 * Spiselig andel når matvaren er en stedfortreder for ingrediensen (datalån eller hentet rad). Andelen er
 * et forhold, som tettheten, og kan brukes. Unntaket er 100 %: en stedfortreder kan være en annen
 * bearbeiding (frossen, tørket, renset), og sier da ingenting om skall og stein på ingrediensen selv.
 */
export function standInEdibleFraction(edibleFraction: number | undefined): number | undefined {
  return edibleFraction === 1 ? undefined : edibleFraction;
}

/** Ord for det som ikke spises, på norsk og engelsk (kildelinjene kan være engelske). */
const INEDIBLE_NB = "(?:skall|skrell|skinn|stein|bein|ben)(?:et|en|er|ene)?";
const INEDIBLE_EN = "(?:shell|skin|bone|peel|rind)s?";
const INCLUDES_INEDIBLE = new RegExp(
  `(?<![\\p{L}])(?:${[
    `(?:med|inkludert|inkl\\.?|i)\\s+${INEDIBLE_NB}`,
    "u(?:skrelte?|pillede?|rensede?|renset)",
    `(?:with|including|in)\\s+(?:the\\s+|their\\s+)?${INEDIBLE_EN}`,
    `${INEDIBLE_EN}[-\\s]on`,
    "bone[-\\s]in",
    "unpeeled",
  ].join("|")})(?![\\p{L}])(?!\\s+(?:er\\s+)?(?:fjernet|removed))`,
  "iu",
);

/**
 * Sier oppskriften uttrykkelig at vekten er med skall, stein eller bein («1 kg reker med skall»)? Gjelder
 * bare linjer med oppgitt vekt eller volum. Vekten av en vanlig norsk pakke er alltid spiselig vekt.
 */
export function lineWeightIncludesInedible(line: RecipeIngredient): boolean {
  if (line.canonicalQuantity === undefined || hasPackageWeightNote(line)) return false;
  return lineTexts(line).some((text) => INCLUDES_INEDIBLE.test(text));
}

const lineTexts = (line: RecipeIngredient): string[] =>
  [line.note, line.form, line.condition, ...(line.sourceLines ?? [])].filter(
    (text) => text !== undefined,
  );

type WeightFacts = Pick<Ingredient, "edibleFraction" | "gramPerPiece" | "gramPerCountedUnit">;

/** Er grammene regnet ut fra stykkvekten i Matvaretabellen? Den er alltid uten skall og bein. */
function isFromPieceWeight(line: RecipeIngredient, facts: WeightFacts | undefined): boolean {
  if (line.displayUnit !== "stk" || line.canonicalUnit !== "g") return false;
  const perPiece =
    line.countedUnit === undefined
      ? facts?.gramPerPiece
      : facts?.gramPerCountedUnit?.[line.countedUnit];
  const grams = (line.displayQuantity ?? 0) * (perPiece ?? 0);
  return grams > 0 && Math.abs(grams - (line.canonicalQuantity ?? 0)) < 1e-6 * grams;
}

/**
 * Hvor mye av den oppgitte vekten som spises:
 * - `edible`: vekten er spiselig vekt, slik oppskriftsmengder ellers er. Ingenting å regne om.
 * - `gross`: vekten er med bein eller skall. `fraction` mangler når ingen kilde har andelen, og da er
 *   vekten ukjent. Den settes aldri til 100 %.
 *
 * Avgjørelsen på linjen går foran. Uten den gjelder ingrediensens andel når oppskriften selv sier at
 * vekten er med bein eller skall. Er ingrediensens andel 100 %, gjelder den en renset vare, og sier
 * ingenting om en linje med bein.
 */
export function lineEdibleWeight(
  line: RecipeIngredient,
  facts: WeightFacts | undefined,
): { basis: "edible" } | { basis: "gross"; fraction?: number } {
  if (line.edibleWeight !== undefined) {
    const { fraction } = line.edibleWeight;
    return fraction === 1 ? { basis: "edible" } : { basis: "gross", fraction };
  }
  if (!lineWeightIncludesInedible(line) || isFromPieceWeight(line, facts))
    return { basis: "edible" };
  const fraction = standInEdibleFraction(facts?.edibleFraction);
  return { basis: "gross", ...(fraction !== undefined ? { fraction } : {}) };
}

/**
 * Andelen prisen per kilo skal rettes med for linjen (se `ediblePrice`): hvor mye av varen, slik den selges,
 * som spises. Er vekten avgjort med en matvare uten skinn, må man kjøpe mer enn oppskriften oppgir (#886).
 * `soldFractionByFoodId` er andelene fra Matvaretabellen.
 */
export function lineEdibleFraction(
  line: RecipeIngredient,
  facts: WeightFacts | undefined,
  soldFractionByFoodId: ReadonlyMap<string, number>,
): number | undefined {
  const weight = lineEdibleWeight(line, facts);
  if (weight.basis === "edible") return facts?.edibleFraction;
  const foodId = line.edibleWeight?.foodId;
  return (foodId && soldFractionByFoodId.get(foodId)) || weight.fraction;
}

/** Dyr som selges hele, på norsk og engelsk. */
const ANIMALS =
  "kylling(?:er)?|høne|høns|gås|kalkun|kanin|ørret(?:er)?|makrell(?:er)?|sild|rødspetter?|" +
  "chickens?|hens?|ducks?|goose|turkeys?|rabbits?|trouts?|mackerels?|herrings?";

/** Stykningsdeler og hele dyr som vanligvis selges med bein eller skall, på norsk og engelsk. */
const USUALLY_WITH_BONE = new RegExp(
  `(?<![\\p{L}])(?:${[
    // Norsk: siste ledd i sammensatte ord («kyllinglår», «lammeskank»).
    "\\p{L}*(?:lår|klubbe|vinge|kotelett|skank|ribbe|knoke|skrott|hale)(?:r|ne|ene|er|n|en|a)?",
    "(?:i\\s+)?deler|hel(?:e|t)?|pinnekjøtt|fårikålkjøtt",
    // Hele dyr oppgitt i antall («1 kylling (ca. 1200 g)», «1 (3 lb) chicken»).
    `(?<![\\d.,/–-])\\d+\\s+(?:\\([^)]*\\)\\s*)?(?:${ANIMALS})(?!\\s+(?:breasts?|tenders?|livers?|stock))`,
    "reker?|rekene|shrimps?|prawns?",
    "(?:blå|o-?|kam|hjerte)?skjell|østers|(?:taske)?krabbe[rn]?|hummer(?:e|en)?|sjøkreps|kreps",
    // Engelsk.
    "parts|whole|thighs?|drumsticks?|drumettes?|legs?|wings?|quarters|(?:spare\\s?)?ribs?|chops|shanks?",
    "oxtails?|knuckles?|hocks?|trotters?|carcass(?:es)?|rack|t-bones?|cutlets?",
    "mussels?|clams?|oysters?|crabs?|lobsters?|crayfish|langoustines?",
    "(?:chicken|poultry|duck|turkey|hen|rabbit)(?:\\s+\\p{L}+|,){0,3}\\s+(?:pieces|up)",
  ].join("|")})(?![\\p{L}])`,
  "iu",
);

/** Ord som sier at det som ikke spises, alt er fjernet. */
const WITHOUT_BONE = new RegExp(
  [
    "bei?nfri",
    "utbei?net",
    "(?:uten|without|no)\\s+(?:\\p{L}+\\s*(?:,|og|eller|and|or)\\s+)?(?:bei?n|bones?|skall|shells?)(?![\\p{L}])",
    "(?<!\\p{L})(?:de-?)?bone(?:less|d)",
    "bones?\\s+(?:removed|out)",
    "(?:bei?n|skall)(?:a|et|ene)?\\s+(?:er\\s+)?fjernet",
    "filet|fillet",
    "kjøttdeig|(?<!\\p{L})(?:kvernet|malt|minced)(?!\\p{L})|(?<!\\p{L})ground",
    // «Renset» er ikke med: rensede blåskjell har skallet på, og renset fisk er sløyd med bein.
    "(?<!\\p{L})(?:shelled|shucked|peeled|pillede?|pilte?|pillet)(?!\\p{L})",
    "(?:krabbe|hummer|skjell)kjøtt|(?:crab|lobster|clam|picked)\\s?meat",
  ].join("|"),
  "iu",
);

/**
 * Må det avgjøres om vekten på linjen er med bein eller skall? Ja for kjøtt, fisk og skalldyr oppgitt i
 * vekt når ordlyden tyder på bein eller skall («chicken parts»), og for alle varer når oppskriften selv
 * sier det. Koden foreslår bare spørsmålet; svaret krever kildens tekst og uavhengig kontroll.
 */
export function needsEdibleWeightDecision(
  line: RecipeIngredient,
  ingredient: WeightFacts & Pick<Ingredient, "canonicalName" | "category">,
): boolean {
  if (line.edibleWeight !== undefined || line.subRecipeId !== undefined) return false;
  if (line.canonicalUnit !== "g" || hasPackageWeightNote(line)) return false;
  if (isFromPieceWeight(line, ingredient)) return false;
  if (lineWeightIncludesInedible(line)) return true;
  if (ingredient.category !== "kjøtt" && ingredient.category !== "fisk_skalldyr") return false;
  const texts = [ingredient.canonicalName, ...lineTexts(line)].join(" | ");
  return USUALLY_WITH_BONE.test(texts) && !WITHOUT_BONE.test(texts);
}
