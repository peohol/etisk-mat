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

const COOKED_CONDITION = /^(?:ferdig)?kokte?$/iu;

/**
 * Kokt står foran varen i samme ledd: «2 cups cooked rice», «3 dl kokt ris». Står det etter («1 cup rice,
 * cooked», «200 g rice cooked in stock»), er varen målt tørr og så kokt.
 */
const COOKED_BEFORE_FOOD = new RegExp(
  "^(?:[^,;]|(?<=\\d),(?=\\d))*?(?<!\\p{L})(?<!(?:not|ikke)\\s+)(?:pre-?|ferdig)?(?:cooked|boiled|kokte?)" +
    "\\s+(?!(?:in|until|according|as|per|with|and|i|til|etter|som|med|og)(?!\\p{L}))\\p{L}",
  "iu",
);

/**
 * Er mengden på linjen målt etter koking? Både tilstanden og kildens ordlyd må si det, når ordlyden er kjent. En
 * mengde koden har satt (standardporsjon, vanlig pakke), er alltid tørr vekt.
 */
export function lineIsMeasuredCooked(line: RecipeIngredient): boolean {
  if (line.canonicalQuantity === undefined) return false;
  if (!COOKED_CONDITION.test(line.condition?.trim() ?? "")) return false;
  if (hasEstimatedQuantityNote(line) || hasPackageWeightNote(line)) return false;
  return line.sourceLines?.some((text) => COOKED_BEFORE_FOOD.test(text)) ?? true;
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
