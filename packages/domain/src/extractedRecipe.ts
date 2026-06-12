import { z } from "zod";

/**
 * Output fra ekstraksjonsagenten (ADR 0052 steg 4): strukturerte FAKTA fra en råkilde,
 * på kildespråket og uten omskriving. Ingen fri prosa, anekdoter eller bilder – det er
 * opphavsrettslig vernet og skal aldri inn i datasettet (ADR 0051).
 *
 * Oversettelse til bokmål, enhetsnormalisering og stilguide skjer i NESTE steg
 * (standardiseringsagenten); dette skjemaet er bevisst tapsfritt og kilde-tro.
 */
export const ExtractedRecipe = z.object({
  /** Tittel slik den står i kilden (kildespråk, uendret). */
  title: z.string().min(1),
  /** Kildespråk (BCP 47, f.eks. "en", "nb", "sv"). */
  language: z.string().min(2),
  /** Rå ingredienslinjer, én per linje, med kildens ordlyd. */
  ingredientLines: z.array(z.string().min(1)).min(1),
  /** Trinn som korte handlinger (kun faktainnholdet i fremgangsmåten). */
  steps: z.array(z.string().min(1)).min(1),
  servings: z.number().int().positive().optional(),
  totalTimeMinutes: z.number().int().positive().optional(),
  /** Kategori slik kilden oppgir den (fritekst, kildespråk). */
  category: z.string().min(1).optional(),
  /** URL-en innholdet ble hentet fra (provenance). */
  sourceUrl: z.string().url(),
});
export type ExtractedRecipe = z.infer<typeof ExtractedRecipe>;
