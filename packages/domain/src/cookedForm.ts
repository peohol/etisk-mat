import { z } from "zod";
import { hasEstimatedQuantityNote } from "./cookingFat";
import { hasPackageWeightNote } from "./packageWeightNote";
import type { RecipeIngredient } from "./recipe";

/**
 * Hvordan en tørr vare (ris, pasta) regnes om når oppskriften måler den ferdig kokt (#932). Næring, klima og pris
 * gjelder den tørre varen, og kokt ris veier omtrent tre ganger så mye.
 */
export const CookedForm = z.object({
  /** Gram tørr vare per gram kokt. */
  dryFraction: z.number().positive().max(1),
  /** Tettheten til den kokte varen, for linjer oppgitt i volum. */
  densityGramPerMl: z.number().positive(),
});
export type CookedForm = z.infer<typeof CookedForm>;

/** Om mengden på en linje med tørr vare er målt før eller etter koking. */
export const MeasuredAs = z.enum(["cooked", "dry"]);
export type MeasuredAs = z.infer<typeof MeasuredAs>;

const word = (pattern: string): string => `(?<![\\p{L}-])(?:${pattern})(?!\\p{L})`;
const has = (pattern: string, text: string): boolean => new RegExp(word(pattern), "iu").test(text);

const COOKED =
  "(?<!(?:not|ikke)\\s)(?:(?:pre-?|ferdig)?(?:cooked|boiled|kokte?)|steamed|dampe(?:t|de))";
const DRY = "un-?cooked|(?:not|ikke)\\s+(?:cooked|kokte?)|dry|dried|raw|ukokte?|tørr[et]?|rå";
/** Ord som tyder på at varen er kokt på forhånd, men ikke avgjør det. */
const LEFTOVER =
  "left-?overs?|day[\\s-]old|cold|cooled|chilled|resten?|rester|dagen\\s+før|gårsdagens|kalde?|(?:av)?kjølte?|avkjølt";
/** Varer som selges tørre og ofte måles kokt. */
const FOOD =
  "\\p{L}*(?:rice|ris(?:en)?|pasta(?:en)?|spagh?etti|macaroni|makaroni|noodles?|nud(?:ler|lene)|basmati|jasmine?|" +
  "penne|fusilli|quinoa|bulgur|couscous|barley|bygg(?:ryn)?|millet|hirse|lentils?|linse(?:r|ne)|beans?|bønne(?:r|ne)|" +
  "chickpeas?|kikerte(?:r|ne))";

/** Hele navnet: «basmati rice», «rice noodles». */
const FOOD_NAME = new RegExp(word(`${FOOD}(?:\\s+${FOOD})*`), "iu");

/** Nevner navnet en vare som selges tørr, men ofte måles kokt? */
export const isOftenMeasuredCooked = (name: string): boolean => FOOD_NAME.test(name);

/** «Kokt» etter varen er en tilberedning av den tørre varen («1 cup rice, cooked», «rice cooked in stock»). */
const COOKED_AS_PREPARATION = new RegExp(`^[^\\d(]*${word(COOKED)}`, "iu");
const COOKED_BY_METHOD = new RegExp(
  `${word(COOKED)}\\s+(?:in|until|according|as|per|i|til|etter|som)(?!\\p{L})`,
  "iu",
);

/** Hva kildens ordlyd sier om når mengden er målt: `silent` når den ikke nevner koking i det hele tatt. */
function wordingOf(text: string): MeasuredAs | "unknown" | "silent" {
  const food = FOOD_NAME.exec(text);
  const before = food ? text.slice(0, food.index) : text;
  const after = food ? text.slice(food.index + food[0].length) : "";
  if (has(COOKED, before)) return food && !has(DRY, text) ? "cooked" : "unknown";
  if (has(COOKED, after)) {
    const isPreparation =
      COOKED_BY_METHOD.test(after) ||
      (COOKED_AS_PREPARATION.test(after) && !has(FOOD, after) && !has(LEFTOVER, after));
    return isPreparation && !has(LEFTOVER, before) ? "dry" : "unknown";
  }
  if (has(DRY, text)) return "dry";
  return food && has(LEFTOVER, before) ? "unknown" : "silent";
}

/**
 * Når er mengden på linjen målt, før eller etter koking? Avgjørelsen på linjen går foran. Ellers må tilstanden og
 * kildens ordlyd si det samme. Tyder en av dem på kokt uten at det er avgjort («2 cups day-old rice», «1 cup rice
 * (cooked)»), er svaret `unknown`, og det blir en sak. En mengde koden har satt (standardporsjon, vanlig pakke),
 * er alltid tørr vekt.
 */
export function measuredFormOf(line: RecipeIngredient): MeasuredAs | "unknown" {
  if (line.canonicalQuantity === undefined) return "dry";
  if (line.measuredAs !== undefined) return line.measuredAs;
  if (hasEstimatedQuantityNote(line) || hasPackageWeightNote(line)) return "dry";
  const condition = line.condition ?? "";
  const isCooked = has(COOKED, condition);
  const wordings = new Set((line.sourceLines ?? []).map(wordingOf).filter((w) => w !== "silent"));
  const [wording, ...others] = wordings;
  if (others.length > 0) return "unknown";
  if (wording === "cooked") return isCooked ? "cooked" : "unknown";
  return wording ?? (isCooked || has(LEFTOVER, condition) ? "unknown" : "dry");
}

/** Er mengden på linjen målt etter koking? */
export const lineIsMeasuredCooked = (line: RecipeIngredient): boolean =>
  measuredFormOf(line) === "cooked";

/** Må det avgjøres om mengden er målt før eller etter koking? Bare for varer koden kan regne om. */
export const needsMeasuredFormDecision = (
  line: RecipeIngredient,
  ingredient: { cookedForm?: CookedForm } | undefined,
): boolean =>
  ingredient?.cookedForm !== undefined &&
  line.subRecipeId === undefined &&
  measuredFormOf(line) === "unknown";

/**
 * Linjen uten kildens ordlyd, slik en redigert linje er: om mengden var målt kokt eller tørr, må da stå på linjen
 * selv. Tom når tilstanden ikke tyder på kokt, eller når det ikke er avgjort.
 */
export function measuredFormToKeep(line: RecipeIngredient): { measuredAs?: MeasuredAs } {
  const measured = measuredFormOf(line);
  if (measured === "unknown") return {};
  const { sourceLines: _sourceLines, ...bare } = line;
  return line.measuredAs !== undefined || measuredFormOf(bare) !== measured
    ? { measuredAs: measured }
    : {};
}

/** Omregningen linjen skal ha, eller `undefined` når den er målt tørr eller kilden mangler tall for varen. */
export const cookedFormOfLine = (
  line: RecipeIngredient,
  ingredient: { cookedForm?: CookedForm } | undefined,
): CookedForm | undefined => (lineIsMeasuredCooked(line) ? ingredient?.cookedForm : undefined);

/**
 * Navnet leseren ser på linjen: «ris (kokt)» når mengden er målt ferdig kokt og verken navnet eller notatet alt
 * sier det. Ingrediensen selv er den tørre varen, og den heter fortsatt «Ris» i handlelisten.
 */
export const lineFoodName = (line: RecipeIngredient, name: string): string =>
  lineIsMeasuredCooked(line) && !/kokt/iu.test(`${name} ${line.note ?? ""}`)
    ? `${name} (kokt)`
    : name;
