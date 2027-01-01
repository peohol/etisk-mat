import { z } from "zod";
import type { MealComponent } from "./foodGroup";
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

/**
 * Hvorfor tilbehøret er med. `servering`: retten trenger det for å være et måltid. `ernaering`: det anbefales fordi måltidet
 * ellers har lite av noe, og retten kan serveres uten.
 */
export const SidePurpose = z.enum(["servering", "ernaering"]);
export type SidePurpose = z.infer<typeof SidePurpose>;

export const ServedWith = z
  .object({
    side: MealSideId,
    /** Gram per person når det ikke er den vanlige porsjonen. */
    grams: z.number().positive().optional(),
    /** Foreslår kilden det selv? */
    inSource: z.boolean(),
    /** Utelatt i eldre data. Les det med `sidePurpose`. */
    purpose: SidePurpose.optional(),
    /** Et godkjent bytte for standardtilbehøret i samme del av måltidet. Uten feltet er tilbehøret standard. */
    alternative: z.literal(true).optional(),
  })
  .strict();
export type ServedWith = z.infer<typeof ServedWith>;

export const sideComponent = (side: MealSideId): MealComponent | undefined => {
  const { component }: MealSide = MEAL_SIDES[side];
  return component;
};

/** Eldre data sier ikke hvorfor: det mettende trengs, og det som hører til selve serveringen, som sirup. Resten anbefales. */
export function sidePurpose({ side, purpose }: ServedWith): SidePurpose {
  const component = sideComponent(side);
  return (
    purpose ?? (component === undefined || component === "mettende" ? "servering" : "ernaering")
  );
}

/** Tilbehøret retten regnes med når ingen har valgt noe annet. */
export const standardSides = (servedWith: readonly ServedWith[] = []): ServedWith[] =>
  servedWith.filter(({ alternative }) => !alternative);

/** Standardtilbehøret retten ikke er et måltid uten. Det som bare anbefales, kan tas bort. */
export const neededSides = (servedWith?: readonly ServedWith[]): ServedWith[] =>
  standardSides(servedWith).filter((served) => sidePurpose(served) === "servering");

/** Alt som er galt med listen over tilbehør. Tom når den er i orden. */
function servedWithProblems(servedWith: readonly ServedWith[]): string[] {
  const problems: string[] = [];
  const sides = new Set<MealSideId>();
  const standards = new Map<MealComponent, ServedWith>();
  for (const { side } of servedWith) {
    if (sides.has(side)) problems.push(`«${side}» står flere ganger.`);
    sides.add(side);
  }
  for (const standard of standardSides(servedWith)) {
    const component = sideComponent(standard.side);
    if (component === undefined) continue;
    const other = standards.get(component);
    if (other)
      problems.push(
        `Høyst ett standardtilbehør for hver del av måltidet: «${other.side}» og «${standard.side}» er samme del (${component}). Sett alternative på det ene.`,
      );
    else standards.set(component, standard);
  }
  for (const served of servedWith.filter(({ alternative }) => alternative)) {
    const component = sideComponent(served.side);
    const standard = component && standards.get(component);
    if (!standard)
      problems.push(`«${served.side}» er et alternativ, men delen har ikke noe standardtilbehør.`);
    else if (sidePurpose(standard) !== sidePurpose(served))
      problems.push(
        `«${served.side}» må ha samme purpose som «${standard.side}», som det er et alternativ til.`,
      );
  }
  return problems;
}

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
     * Det retten spises med, og som ikke står i ingredienslisten: høyst ett standardtilbehør for hver del av måltidet, og så
     * mange godkjente alternativer som passer. Standarden regnes med når hele måltider sammenlignes (`mealAdditions`), og
     * energien trekkes fra måltidets når porsjonen kontrolleres.
     */
    servedWith: z
      .array(ServedWith)
      .min(1)
      .superRefine((served, context) => {
        for (const message of servedWithProblems(served))
          context.addIssue({ code: z.ZodIssueCode.custom, message });
      })
      .optional(),
  })
  .strict();
export type RecipePortions = z.infer<typeof RecipePortions>;

/** En vurdering slik en agent leverer den. Kildens ord og versjonen av referansene setter koden. */
export const PortionDecision = RecipePortions.omit({ source: true })
  .extend({ review: PortionReview.omit({ reference: true }) })
  .strict();
export type PortionDecision = z.infer<typeof PortionDecision>;
