import { z } from "zod";
import type { Ingredient } from "./ingredient";
import { hasPackageWeightNote } from "./packageWeightNote";
import { gramPerPieceFor } from "./pieceSize";
import type { RecipeIngredient } from "./recipe";
import { variantOfLine } from "./variantWeight";

/**
 * Vekt oppgitt med bein, skall (issue #868) eller væske i boksen (#910). Næring, klima, dyrevelferd og etikk
 * regnes av det som spises, så en slik vekt ganges med matvarens spiselige andel fra Matvaretabellen, eller for
 * hermetikk med andelen av en butikkvare som er uten væske. Prisen regnes av vekten man kjøper, men kiloprisen
 * for hermetikk er alt uten væske (ADR 20261228-zez8), så der regnes den av det som spises. Regelen står bare
 * her, og alle beregninger bruker den gjennom massen til linjen.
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
    /** Strekkoden til butikkvaren andelen uten væske er hentet fra (#910). */
    productEan: z.string().min(1).optional(),
  })
  .strict()
  .refine(({ foodId, productEan }) => foodId === undefined || productEan === undefined, {
    message: "Andelen kommer fra enten Matvaretabellen eller en butikkvare, ikke begge.",
  });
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

const AMOUNT = "[\\d½¼¾⅓⅔]\\s*-?\\s*(?:oz|ounces?|g|gram|kg|lbs?|pounds?)\\.?(?![\\p{L}])";
const CONTAINER = "(?<![\\p{L}])(?:cans?|tins?|jars?|boks(?:en|er)?|glass(?:et)?)(?![\\p{L}])";
/** Komma skiller ledd i kildelinjen, men ikke i et desimaltall. */
const SAME_PHRASE = "(?:[^,;]|(?<=\\d),(?=\\d))*?";
/** Boks eller glass med oppgitt vekt: «1 can (15 oz)», «10 oz (280 g) can», «1 boks (400 g)». */
const SIZED_CONTAINER = new RegExp(
  `${AMOUNT}${SAME_PHRASE}${CONTAINER}|${CONTAINER}${SAME_PHRASE}${AMOUNT}`,
  "iu",
);
const LIQUID_REMOVED =
  /(?<!\p{L})(?<!(?:not|ikke)\s+)(?:drained|avrent|avsilt|(?:uten|without)\s+(?:the\s+)?(?:væsken?|laken?|liquid|brine))(?!\p{L})/iu;
/** Vekten som er oppgitt, er alt vekten uten væske: «10 oz drained weight», «avrent vekt 240 g». */
const DRAINED_WEIGHT = /(?:drained|avrent|avsilt)\s+(?:weight|wt|vekt)/iu;

/** Er vekten i kildelinjen vekten på en boks eller et glass, og ikke oppgitt som vekt uten væske? */
export const statesContainerWeight = (sourceLine: string): boolean =>
  SIZED_CONTAINER.test(sourceLine) && !DRAINED_WEIGHT.test(sourceLine);

/**
 * Oppgir kilden vekten på en boks, og sier på linjen («1 can (15 oz) black beans, drained») eller i fremgangsmåten
 * (`withLiquidFromSteps`, #1078) at væsken helles av? Da gjelder vekten trolig også væsken. Mål av maten selv
 * («2 cups (480 g) chickpeas, drained») gjør det ikke. Notatet modellen har skrevet, avgjør ingenting.
 */
export const statesWeightWithLiquid = ({
  sourceLines = [],
  weightWithLiquid = false,
}: {
  sourceLines?: readonly string[] | undefined;
  weightWithLiquid?: boolean | undefined;
}): boolean =>
  weightWithLiquid ||
  sourceLines.some((text) => statesContainerWeight(text) && LIQUID_REMOVED.test(text));

/** Kan vekten på linjen være med væsken i boksen? */
export const lineWeightIncludesLiquid = (line: RecipeIngredient): boolean =>
  line.canonicalUnit === "g" &&
  line.canonicalQuantity !== undefined &&
  !hasPackageWeightNote(line) &&
  statesWeightWithLiquid(line);

export type WeightFacts = Pick<
  Ingredient,
  "edibleFraction" | "gramPerPiece" | "gramPerPieceBySize" | "gramPerCountedUnit" | "variantWeights"
>;

/** «Skrelt», men ikke «ikke skrelt» eller «trenger ikke å skrelles». */
const PEELED =
  /(?<!\p{L})(?<!(?<!\p{L})(?:not|ikke)\s+(?:\p{L}+\s+){0,2})(?:skrel(?:te?|let|lede|les)|peeled)(?!\p{L})/iu;
const isPeeled = (line: RecipeIngredient): boolean =>
  lineTexts(line).some((text) => PEELED.test(text));

/**
 * Er varen på linjen en variant som veies og spises med skallet? Da er vekten den man kjøper. Bare ingredienslinjen leses:
 * står det bare i et steg at varen skal skrelles, regnes den fortsatt med skall.
 */
export const isEatenWithPeel = (line: RecipeIngredient, facts: WeightFacts | undefined): boolean =>
  variantOfLine(line, facts)?.eatenWithPeel === true && !isPeeled(line);

/**
 * Er grammene regnet ut fra stykkvekten i kilden? Den er uten skall og bein, bortsett fra for `eatenWithPeel`. De fleste
 * linjer har bare antallet, og da regnes vekten ut av den.
 */
function isFromPieceWeight(line: RecipeIngredient, facts: WeightFacts | undefined): boolean {
  if (line.displayUnit !== "stk") return false;
  if (line.canonicalQuantity === undefined) return true;
  if (line.canonicalUnit !== "g") return false;
  const perPiece =
    line.countedUnit === undefined
      ? gramPerPieceFor(line, facts)
      : facts?.gramPerCountedUnit?.[line.countedUnit];
  const grams = (line.displayQuantity ?? 0) * (perPiece ?? 0);
  return grams > 0 && Math.abs(grams - (line.canonicalQuantity ?? 0)) < 1e-6 * grams;
}

/**
 * Hvor mye av den oppgitte vekten som spises:
 * - `edible`: vekten er spiselig vekt, slik oppskriftsmengder ellers er. Ingenting å regne om.
 * - `gross`: vekten er med bein, skall eller væske. `fraction` mangler når ingen kilde har andelen, og da er
 *   vekten ukjent. Den settes aldri til 100 %. Andelen er 0 for kokevann som helles av (#1121).
 *
 * Avgjørelsen på linjen går foran. Uten den gjelder ingrediensens andel når oppskriften selv sier at
 * vekten er med bein eller skall, eller at en vare veid med skall er skrelt. Er ingrediensens andel 100 %, gjelder den
 * en renset vare, og sier ingenting om en linje med bein. Er vekten med væske, er andelen ukjent til den er avgjort.
 */
export function lineEdibleWeight(
  line: RecipeIngredient,
  facts: WeightFacts | undefined,
): { basis: "edible" } | { basis: "gross"; fraction?: number } {
  if (line.cookingWater !== undefined) {
    const { use } = line.cookingWater;
    if (use === "stays") return { basis: "edible" };
    return { basis: "gross", ...(use === "poured_off" ? { fraction: 0 } : {}) };
  }
  if (line.edibleWeight !== undefined) {
    const { fraction } = line.edibleWeight;
    return fraction === 1 ? { basis: "edible" } : { basis: "gross", fraction };
  }
  if (lineWeightIncludesLiquid(line)) return { basis: "gross" };
  const isPieceWeight = isFromPieceWeight(line, facts);
  const includesInedible =
    variantOfLine(line, facts)?.eatenWithPeel === true
      ? isPieceWeight && isPeeled(line)
      : !isPieceWeight && lineWeightIncludesInedible(line);
  if (!includesInedible) return { basis: "edible" };
  const fraction = standInEdibleFraction(facts?.edibleFraction);
  return { basis: "gross", ...(fraction !== undefined ? { fraction } : {}) };
}

/**
 * Notatet slik leseren ser det. Er vekten på linjen med væsken i boksen, er «uten væsken» feil ved siden av den.
 * Da står det i stedet hva man skal gjøre: «420 g … 1 boks, hell av væsken» (#910).
 */
export const lineNoteText = ({
  note,
  edibleWeight,
}: Pick<RecipeIngredient, "note" | "edibleWeight">): string | undefined =>
  edibleWeight?.productEan === undefined
    ? note
    : note?.replace(/(?<!\p{L})uten væsken?(?!\p{L})/u, "hell av væsken");

/**
 * Andelen prisen per kilo skal rettes med for linjen (se `ediblePrice`): hvor mye av varen, slik den selges,
 * som spises. Er vekten avgjort med en matvare uten skinn, må man kjøpe mer enn oppskriften oppgir (#886).
 * Spises varen med skallet, kjøper man akkurat det man spiser. `soldFractionByFoodId` er andelene fra Matvaretabellen.
 */
export function lineEdibleFraction(
  line: RecipeIngredient,
  facts: WeightFacts | undefined,
  soldFractionByFoodId: ReadonlyMap<string, number>,
): number | undefined {
  if (line.cookingWater !== undefined) return facts?.edibleFraction;
  const weight = lineEdibleWeight(line, facts);
  // Kiloprisen for hermetikk er alt uten væske, så vekten skal ikke rettes en gang til (#910).
  const isDrained = line.edibleWeight?.productEan !== undefined;
  if (weight.basis === "edible" && isEatenWithPeel(line, facts)) return 1;
  if (weight.basis === "edible" || isDrained) return facts?.edibleFraction;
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
    `(?<![\\d.,/–-])\\d+\\s+(?:ea\\.?\\s+)?(?:\\([^)]*\\)\\s*)?(?:${ANIMALS})(?!\\s+(?:breasts?|tenders?|livers?|stock))`,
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
 * Må det avgjøres om vekten på linjen er med bein, skall eller væske? Ja for en boks der væsken helles av, for vann
 * når det er uklart om det helles av (#1121), for kjøtt, fisk og skalldyr oppgitt i vekt når ordlyden tyder på bein
 * eller skall («chicken parts»), og for alle varer når oppskriften selv sier det. Koden foreslår bare spørsmålet; svaret krever kildens tekst og uavhengig kontroll.
 */
export function needsEdibleWeightDecision(
  line: RecipeIngredient,
  ingredient: WeightFacts & Pick<Ingredient, "canonicalName" | "category">,
): boolean {
  if (line.cookingWater !== undefined) return line.cookingWater.use === "unclear";
  if (line.edibleWeight !== undefined || line.subRecipeId !== undefined) return false;
  if (line.canonicalUnit !== "g" || hasPackageWeightNote(line)) return false;
  if (lineWeightIncludesLiquid(line)) return true;
  if (isFromPieceWeight(line, ingredient)) return false;
  if (lineWeightIncludesInedible(line)) return true;
  if (ingredient.category !== "kjøtt" && ingredient.category !== "fisk_skalldyr") return false;
  const texts = [ingredient.canonicalName, ...lineTexts(line)].join(" | ");
  return USUALLY_WITH_BONE.test(texts) && !WITHOUT_BONE.test(texts);
}
