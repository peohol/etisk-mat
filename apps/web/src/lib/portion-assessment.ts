import { z } from "zod";
import { Id, recipeCategoryIds } from "@etisk-mat/domain";

/* Formatet på den faglige gjennomgangen av porsjonene (docs/plans/porsjonssystem/vurdering.json), som Etisk mat
   Kunnskap skriver og utredningen regner med. Beregnede tall gjentas ikke her: de kommer fra uttrekket. Brukes ikke
   av nettstedet. */

const text = z.string().trim().min(1);
const Meal = z.enum(recipeCategoryIds("meals"));
export const Certainty = z.enum(["lav", "middels", "høy"]);

export const FINDING_CATEGORIES = {
  A: "Dokumenterbar data- eller beregningsfeil",
  B: "Lite hensiktsmessig porsjonsangivelse i kilden",
  C: "Forutsetter tilbehør eller andre deler av måltidet",
  D: "Upresis eller feil kategorisering",
  E: "Plausibel variasjon som bør bevares",
  F: "For svakt grunnlag til å konkludere",
} as const;
export type FindingCategory = keyof typeof FINDING_CATEGORIES;

/** Hva retten er i måltidet, uavhengig av hvor god den er ernæringsmessig. */
export const MEAL_PARTS = {
  selvstendig: "Et helt måltid alene",
  trenger_tilbehor: "Hoveddelen av et måltid, men trenger noe ved siden av",
  tilbehor: "Spises sammen med noe annet",
  annet: "Ikke en del av et hovedmåltid, som dessert, snacks og kaffebakst",
} as const;
export type MealPart = keyof typeof MEAL_PARTS;
const keysOf = <K extends string>(record: Record<K, unknown>) =>
  z.enum(Object.keys(record) as [K, ...K[]]);

/** Laveste, vanlige og høyeste verdi. */
const RangeFields = z
  .object({
    low: z.number().nonnegative(),
    reference: z.number().positive(),
    high: z.number().positive(),
  })
  .strict();
const isOrdered = ({ low, reference, high }: z.infer<typeof RangeFields>) =>
  low <= reference && reference <= high;
const ORDERED = { message: "low ≤ reference ≤ high." };
const Range = RangeFields.refine(isOrdered, ORDERED);
export type ReferenceRange = z.infer<typeof Range>;

/** En dokumenterbar feil, slik simuleringen kan rette den. `line` er plassen i ingredienslisten, fra 0. */
export const CorrectionChange = z.discriminatedUnion("type", [
  z.object({ type: z.literal("servings"), value: z.number().int().positive() }).strict(),
  z
    .object({
      type: z.literal("grams"),
      line: z.number().int().nonnegative(),
      value: z.number().positive(),
    })
    .strict(),
  z
    .object({
      type: z.literal("ingredient"),
      line: z.number().int().nonnegative(),
      ingredientId: Id,
    })
    .strict(),
  z.object({ type: z.literal("add"), ingredientId: Id, grams: z.number().positive() }).strict(),
  z.object({ type: z.literal("remove"), line: z.number().int().nonnegative() }).strict(),
]);
export type CorrectionChange = z.infer<typeof CorrectionChange>;

/** Hvor mange standardporsjoner hele oppskriften gir, med laveste og høyeste rimelige antall. */
export const StandardServings = z
  .object({
    servings: z.number().int().positive(),
    low: z.number().int().positive(),
    high: z.number().int().positive(),
    reason: text,
    /** Begrunnelsen når porsjonen ligger utenfor kontrollintervallet og bør bli der. */
    exception: text.optional(),
  })
  .strict()
  .refine(({ servings, low, high }) => low <= servings && servings <= high, {
    message: "low ≤ servings ≤ high.",
  });

export const RecipePortionAssessment = z
  .object({
    recipeId: Id,
    source: z
      .object({
        /** Kildens ord om porsjonene, eller at den ikke oppgir noe. */
        statement: text,
        url: z.string().url().optional(),
        note: text.optional(),
      })
      .strict(),
    findings: z
      .array(
        z.object({ category: keysOf(FINDING_CATEGORIES), text, certainty: Certainty }).strict(),
      )
      .min(1),
    uncertainty: Certainty,
    followUp: text,
    /** Måltidet standardporsjonen vurderes mot. Utelates når retten ikke hører til et måltid. */
    primaryMeal: Meal.optional(),
    mealPart: keysOf(MEAL_PARTS),
    /** Det retten vanligvis spises med, og som ikke er med i ingredienslisten. */
    eatenWith: z
      .array(
        z
          .object({
            name: text,
            gramsPerServing: z.number().positive(),
            kcalPerServing: z.number().nonnegative(),
            /** Nevner kilden tilbehøret selv? */
            inSource: z.boolean(),
            basis: text,
          })
          .strict(),
      )
      .default([]),
    /** Ferdig tilberedt vekt av hele oppskriften, som intervall. */
    cookedGrams: z
      .object({ low: z.number().positive(), high: z.number().positive(), basis: text })
      .strict()
      .refine(({ low, high }) => low <= high, { message: "low ≤ high." })
      .optional(),
    /** Vanlig porsjon for denne typen rett (faggrunnlaget del 3). Går foran gruppen i `references.cookedGrams`. */
    typicalGrams: RangeFields.extend({ basis: text }).refine(isOrdered, ORDERED).optional(),
    /** Rettelsene til modell B. Bare dokumenterbare feil (A). */
    corrections: z
      .array(
        z
          .object({
            field: text,
            old: text,
            new: text,
            change: CorrectionChange,
            source: text,
            certainty: Certainty,
          })
          .strict(),
      )
      .default([]),
    /** Modell D: energiintervallet for måltidet, og faglig vurdering av avvik. */
    modelD: StandardServings,
    /** Modell E: også vekt, energitetthet, rolle, tilbehør og hva kilden mener. */
    modelE: StandardServings,
  })
  .strict();
export type RecipePortionAssessment = z.infer<typeof RecipePortionAssessment>;

export const PortionAssessment = z
  .object({
    references: z
      .object({
        /** kcal for hele måltidet. */
        meals: z.record(Meal, Range),
        /** Hoveddelens andel av energien i måltidet når retten trenger tilbehør, i [0, 1]. */
        mainPartShare: Range,
        /** Gram ferdig mat per person, etter hva retten er i måltidet. */
        cookedGrams: z.record(keysOf(MEAL_PARTS), Range),
        basis: text,
      })
      .strict(),
    recipes: z.array(RecipePortionAssessment),
  })
  .strict()
  .superRefine(({ recipes }, ctx) => {
    recipes.forEach(({ recipeId, findings, corrections }, index) => {
      if (recipes.findIndex((recipe) => recipe.recipeId === recipeId) !== index)
        ctx.addIssue({
          code: "custom",
          path: ["recipes", index],
          message: `${recipeId} står to ganger.`,
        });
      if (corrections.length > 0 && !findings.some(({ category }) => category === "A"))
        ctx.addIssue({
          code: "custom",
          path: ["recipes", index, "corrections"],
          message: "En rettelse krever et funn i kategori A.",
        });
    });
  });
export type PortionAssessment = z.infer<typeof PortionAssessment>;
