import { z } from "zod";

/**
 * Output fra ekstraksjonsagenten (ADR 0052 steg 4): strukturerte FAKTA fra en råkilde,
 * på kildespråket og uten omskriving. Ingen fri prosa, anekdoter eller bilder – det er
 * opphavsrettslig vernet og skal aldri inn i datasettet (ADR 0051).
 *
 * Oversettelse til bokmål, enhetsnormalisering og stilguide skjer i NESTE steg
 * (standardiseringsagenten); dette skjemaet er bevisst tapsfritt og kilde-tro.
 */
/**
 * En navngitt del av kildens ingrediensliste (ADR 0054), f.eks. «Tomatsaus» / «Hvit saus».
 * `name` utelates for linjer som står før første overskrift i kilden.
 */
export const ExtractedIngredientSection = z.object({
  /** Seksjonsnavn slik kilden oppgir det (kildespråk, uendret). */
  name: z.string().min(1).optional(),
  /** Linjene i seksjonen, i kildens rekkefølge (samme ordlyd som i `ingredientLines`). */
  lines: z.array(z.string().min(1)).min(1),
});
export type ExtractedIngredientSection = z.infer<typeof ExtractedIngredientSection>;

export const ExtractedRecipe = z
  .object({
    /** Tittel slik den står i kilden (kildespråk, uendret). */
    title: z.string().min(1),
    /** Kildespråk (BCP 47, f.eks. "en", "nb", "sv"). */
    language: z.string().min(2),
    /** Rå ingredienslinjer, én per linje, med kildens ordlyd. */
    ingredientLines: z.array(z.string().min(1)).min(1),
    /**
     * Kildens seksjonsinndeling av ingredienslisten (ADR 0054), når den har en. Tapsfri
     * gjengivelse: flatet ut skal seksjonene gi NØYAKTIG `ingredientLines` (håndheves under),
     * slik at `ingredientLines` forblir den kanoniske lista for dedup m.m.
     */
    ingredientSections: z.array(ExtractedIngredientSection).min(1).optional(),
    /** Trinn som korte handlinger (kun faktainnholdet i fremgangsmåten). */
    steps: z.array(z.string().min(1)).min(1),
    servings: z.number().int().positive().optional(),
    totalTimeMinutes: z.number().int().positive().optional(),
    /** Kategori slik kilden oppgir den (fritekst, kildespråk). */
    category: z.string().min(1).optional(),
    /** URL-en innholdet ble hentet fra (provenance). */
    sourceUrl: z.string().url(),
  })
  .superRefine((extract, ctx) => {
    if (extract.ingredientSections === undefined) return;
    const flattened = extract.ingredientSections.flatMap((section) => section.lines);
    const matches =
      flattened.length === extract.ingredientLines.length &&
      flattened.every((line, index) => line === extract.ingredientLines[index]);
    if (!matches) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["ingredientSections"],
        message:
          "ingredientSections flatet ut må være identisk med ingredientLines (samme linjer i samme rekkefølge).",
      });
    }
  });
export type ExtractedRecipe = z.infer<typeof ExtractedRecipe>;

/**
 * Nødutgang-svaret ekstraksjonsagenten gir når råinnholdet IKKE er en komplett oppskrift (ADR 0052
 * steg 4 / ADR 0134). Prompten (`recipe-extraction`) ber agenten svare med nøyaktig
 * `{"error": "ingen komplett oppskrift funnet"}` i slike tilfeller. Skjemaet er `strict` (ingen
 * oppskriftsfelt tillatt), slik at et DELVIS oppskrifts-svar (f.eks. `{error, title}`) ikke
 * feiltolkes som nødutgang og dermed forkastes uberettiget – det faller i stedet til ordinær
 * valideringsfeil (stopp for nytt forsøk).
 */
export const ExtractionNoRecipeResponse = z.object({ error: z.string().min(1) }).strict();
export type ExtractionNoRecipeResponse = z.infer<typeof ExtractionNoRecipeResponse>;

/**
 * Tolker rå modell-tekst som nødutgang-svaret over. Returnerer agentens begrunnelse (for forkastnings-
 * notatet) hvis teksten er et gyldig nødutgangssvar, ellers `undefined`. Ren og ikke-kastende: ugyldig
 * JSON eller et oppskriftssvar gir `undefined`.
 */
export function noRecipeFoundReason(rawText: string): string | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText) as unknown;
  } catch {
    return undefined;
  }
  const result = ExtractionNoRecipeResponse.safeParse(parsed);
  return result.success ? result.data.error : undefined;
}
