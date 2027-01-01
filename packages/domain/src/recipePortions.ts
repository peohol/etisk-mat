import { z } from "zod";
import { DishWeightId, Meal, MEAL_SIDES, type MealSide, MealSideId } from "./portionReference";
import { ServingsRange } from "./servingsRange";

/**
 * Porsjonene til en oppskrift (ADR 20270101-h4x4). `Recipe.servings` er standardporsjonene appen regner med. Her står det
 * kilden sier, vurderingen bak tallet, og hva retten er i måltidet. Lagres i oppskriftsfila, som kategoriene.
 */

const text = z.string().trim().min(1);

/** Det kilden sier om porsjonene. Endres aldri av en vurdering. Tom når kilden ikke oppgir noe. */
export const SourceServings = z
  .object({
    /** Kildens egne ord. */
    text: text.optional(),
    /** Antall personer eller porsjoner. */
    servings: z.number().int().positive().optional(),
    /** Kilden oppgir et intervall («6–8»). */
    range: ServingsRange.optional(),
    /** Antall enheter, som ikke er det samme som personer («12–14 pannekaker»). */
    units: z
      .object({
        count: z.number().int().positive(),
        /** Laveste antall når kilden oppgir et intervall. */
        countMin: z.number().int().positive().optional(),
        label: text,
      })
      .strict()
      .refine(({ count, countMin }) => countMin === undefined || countMin < count, {
        message: "countMin må være lavere enn count.",
      })
      .optional(),
  })
  .strict()
  .refine(({ servings, range }) => servings === undefined || range === undefined, {
    message: "Kilden oppgir enten ett antall eller et intervall.",
    path: ["range"],
  });
export type SourceServings = z.infer<typeof SourceServings>;

/** Hva som er uvanlig ved en porsjon. Id-ene lagres med oppskriften når avviket er godtatt. */
export const PortionSignal = z.enum(["lite energi", "mye energi", "lite mat", "mye mat"]);
export type PortionSignal = z.infer<typeof PortionSignal>;

export const PortionReview = z
  .object({
    /** Antallet vurderingen gjelder. Er oppskriften endret siden, gjelder den ikke lenger. */
    servings: z.number().int().positive(),
    reason: text,
    certainty: z.enum(["lav", "middels", "høy"]),
    /** Måltidet porsjonen er vurdert mot, når det ikke er det med høyest referanse. */
    primaryMeal: Meal.optional(),
    /** Typen rett porsjonen er veid mot. Flere når retten består av flere deler. */
    weighedAs: z.array(DishWeightId).min(1).optional(),
    /** Anslått ferdig vekt av hele oppskriften med `servings` porsjoner. Brukes bare i kontrollen, aldri i næring, pris eller skår. */
    cookedGrams: z
      .object({ low: z.number().positive(), high: z.number().positive(), basis: text })
      .strict()
      .refine(({ low, high }) => low <= high, { message: "low ≤ high." })
      .optional(),
    /** Avvik fra referansen som er vurdert og bør bli stående. Et nytt avvik må vurderes på nytt. */
    accepted: z
      .object({ signals: z.array(PortionSignal).min(1), reason: text })
      .strict()
      .optional(),
    /** Versjonen av referansene porsjonen er vurdert mot. */
    reference: z.string().regex(/^portion-reference@\d+\.\d+\.\d+$/),
  })
  .strict();
export type PortionReview = z.infer<typeof PortionReview>;

export const ServedWith = z
  .object({
    side: MealSideId,
    /** Gram per person når det ikke er den vanlige porsjonen. */
    grams: z.number().positive().optional(),
    /** Foreslår kilden det selv? */
    inSource: z.boolean(),
  })
  .strict();
export type ServedWith = z.infer<typeof ServedWith>;

export const RecipePortions = z
  .object({
    source: SourceServings,
    review: PortionReview.optional(),
    /**
     * Bare for hovedretter: måltidene retten er et helt måltid til alene. Tom når den trenger tilbehør til alle. Utelatt
     * når det ikke er vurdert. Handler om hvordan retten serveres, ikke om den er næringsrik.
     */
    completeFor: z.array(Meal).optional(),
    /**
     * Alt retten vanligvis spises med, og som ikke står i ingredienslisten. Ta med det mettende (ris, poteter, brød):
     * energien trekkes fra måltidets når porsjonen kontrolleres. Det som er én bestemt vare, er rettens standardtilbehør
     * når hele måltider regnes ut (`mealAdditions`). Derfor høyst ett for hver del av måltidet.
     */
    servedWith: z
      .array(ServedWith)
      .min(1)
      .refine(
        (served) => {
          const filled = served.flatMap(({ side }) => {
            const { component, madeOf }: MealSide = MEAL_SIDES[side];
            return madeOf && component ? [component] : [];
          });
          return new Set(filled).size === filled.length;
        },
        { message: "Høyst ett bestemt tilbehør for hver del av måltidet." },
      )
      .optional(),
  })
  .strict();
export type RecipePortions = z.infer<typeof RecipePortions>;

/** En vurdering slik en agent leverer den. Kildens ord og versjonen av referansene setter koden. */
export const PortionDecision = RecipePortions.omit({ source: true })
  .extend({ review: PortionReview.omit({ reference: true }) })
  .strict();
export type PortionDecision = z.infer<typeof PortionDecision>;
