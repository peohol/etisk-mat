import { z } from "zod";
import { Id, IsoDateTime, LifecycleStatus, Slug } from "./common";
import { CanonicalUnit, DisplayUnit, displayToCanonical, hasDeterministicConversion } from "./units";
import { SourceMetadata } from "./source";
import { Score } from "./score";

/**
 * En ingrediens slik den brukes i en oppskrift.
 * Visningsmengden holdes i tillatt visningsenhet (g/ml/ts/ss/stk), mens kanonisk
 * mengde (g/ml) brukes til all intern beregning.
 *
 * Konsistens: når visningsenheten har en deterministisk omregning (g/ml/ts/ss),
 * må `canonicalUnit`/`canonicalQuantity` stemme med den. For `stk` finnes ikke
 * omregningsgrunnlaget i RecipeIngredient alene (det krever standardvekt per
 * ingrediens), så konsistensen valideres ikke her – men kanonisk mengde må
 * fortsatt oppgis eksplisitt (g/ml).
 */
export const RecipeIngredient = z
  .object({
    ingredientId: Id,
    displayQuantity: z.number().positive(),
    displayUnit: DisplayUnit,
    canonicalQuantity: z.number().positive(),
    canonicalUnit: CanonicalUnit,
    /** Tilberedningsnotat, f.eks. "finhakket". Norsk bokmål. */
    note: z.string().min(1).optional(),
    optional: z.boolean().default(false),
  })
  .superRefine((ingredient, ctx) => {
    if (!hasDeterministicConversion(ingredient.displayUnit)) {
      return;
    }
    const expected = displayToCanonical(ingredient.displayQuantity, ingredient.displayUnit);
    if (ingredient.canonicalUnit !== expected.unit) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["canonicalUnit"],
        message: `Forventet kanonisk enhet "${expected.unit}" for visningsenhet "${ingredient.displayUnit}".`,
      });
    }
    if (Math.abs(ingredient.canonicalQuantity - expected.quantity) > 1e-6) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["canonicalQuantity"],
        message: `Kanonisk mengde ${ingredient.canonicalQuantity} stemmer ikke med forventet ${expected.quantity} (${ingredient.displayQuantity} ${ingredient.displayUnit}).`,
      });
    }
  });
export type RecipeIngredient = z.infer<typeof RecipeIngredient>;

export const Recipe = z.object({
  id: Id,
  /** Tittel på norsk bokmål. */
  title: z.string().min(1),
  slug: Slug,
  description: z.string().optional(),
  servings: z.number().int().positive(),
  /** Anslått total tilberedningstid i minutter (valgfri metadata). */
  totalTimeMinutes: z.number().int().positive().optional(),
  /**
   * Anslått pris per porsjon i norske kroner. Faktatall (grovt anslag) – bør på sikt
   * knyttes til en priskilde. Valgfritt i v1; vises tydelig som anslag.
   */
  pricePerServingNok: z.number().nonnegative().optional(),
  ingredients: z.array(RecipeIngredient).min(1),
  /** Utstyr som trengs (valgfritt). Norsk bokmål. */
  equipment: z.array(z.string().min(1)).default([]),
  /** Forberedelser (mise en place), ett steg per element. Norsk bokmål. */
  preparationSteps: z.array(z.string().min(1)).default([]),
  /** Tilbereding (selve kokingen/stekingen), ett steg per element. Norsk bokmål. */
  cookingSteps: z.array(z.string().min(1)).default([]),
  /** Flat fremgangsmåte (kanonisk for matlagingsmodus), ett steg per element. Norsk bokmål. */
  steps: z.array(z.string().min(1)).min(1),
  /** Ikke-forhandlelig: provenance er PÅKREVD. Ingen oppskrift uten kilde. */
  source: SourceMetadata,
  /**
   * Oppskriftsnivåskårer. Skal beregnes fra underliggende data,
   * ikke som naivt gjennomsnitt av ferdige ingrediensskårer.
   */
  scores: z.array(Score).default([]),
  /** Hvilken pipeline-kjøring som produserte/oppdaterte oppskriften (valgfri kobling). */
  provenanceRunId: Id.optional(),
  tags: z.array(z.string().min(1)).default([]),
  /** Livssyklus. Oppskrift har alltid påkrevd `source`, så publisering har alltid kilde. */
  status: LifecycleStatus.default("draft"),
  /** Markerer eksempel-/placeholderdata på entitetsnivå. */
  isExampleData: z.boolean().default(false),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
}).refine((recipe) => recipe.status !== "published" || !recipe.isExampleData, {
  message: "Eksempeldata kan ikke ha status 'published'.",
  path: ["status"],
});
export type Recipe = z.infer<typeof Recipe>;
