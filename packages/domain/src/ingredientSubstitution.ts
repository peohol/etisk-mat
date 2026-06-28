import { z } from "zod";
import { Confidence, Id, IsoDateTime, LifecycleStatus } from "./common";
import { SourceMetadata } from "./source";

/**
 * Oppskrift-scopede ingrediens-substitusjoner (ADR 0124): konkrete alternativer for ÉN bestemt
 * ingredienslinje i ÉN oppskrift – f.eks. «bytt smør → olivenolje» på linje 3 i en kakeoppskrift –
 * ment vist i ingredienslista og i matlagingsmodus.
 *
 * DISTINKT fra de GLOBALE brukerpreferansene (`SubstitutionRule` i `ingredientPreferences.ts`,
 * ADR 0045), som rangerer/filtrerer oppskrifter på tvers av hele korpuset og lagres per bruker uten
 * kilde. En `IngredientSubstitution` er derimot KILDEBELAGT, redaksjonelt oppskriftsinnhold – på linje
 * med ingredienser og skårer – og følger den vanlige review-/publiseringsflyten. En KI-agent kan
 * FORESLÅ substitusjoner (tekst-tolkning), men forslaget valideres mot dette skjemaet og går gjennom
 * review før `published` (CLAUDE.md prinsipp 1, 3, 5, 9).
 *
 * VIKTIG (denne PR-en): dette er KUN datakontrakten. Modellen er ikke knyttet til persistens, scoring,
 * cook-mode eller UI ennå – det kommer i senere slices (egne PR-er).
 */

/**
 * Ett erstatnings-alternativ i en substitusjon. Rikere enn de globale reglenes `toIngredientIds: Id[]`
 * fordi en konkret linje-substitusjon kan kreve mengdejustering og kontekst.
 */
export const SubstitutionAlternative = z.object({
  /** Erstatnings-ingrediensen. */
  ingredientId: Id,
  /**
   * Mengdeforhold mot originalen (1,0 = 1:1, 0,5 = halvparten så mye). Valgfri – utelates når
   * alternativet brukes i samme mengde som originalen.
   */
  ratio: z.number().positive().optional(),
  /** Tilberedningsnotat eller forbehold for dette alternativet, f.eks. «gir litt fastere resultat». Norsk bokmål. */
  note: z.string().min(1).optional(),
});
export type SubstitutionAlternative = z.infer<typeof SubstitutionAlternative>;

export const IngredientSubstitution = z
  .object({
    id: Id,
    /** Oppskriften substitusjonen hører til. */
    recipeId: Id,
    /**
     * 0-basert posisjon i `Recipe.ingredients` (= DB-nøkkelen `(recipe_id, position)`). Vi refererer
     * linjens POSISJON, ikke `ingredientId`, av samme grunn som `StepIngredientRef` (ADR 0026): samme
     * ingrediens kan stå på flere linjer, og substitusjonen må vite NØYAKTIG hvilken linje den gjelder.
     */
    recipeIngredientPosition: z.number().int().nonnegative(),
    /** Erstatnings-alternativene, i prioritert rekkefølge. Minst ett. */
    alternatives: z.array(SubstitutionAlternative).min(1),
    /** Kort begrunnelse/kontekst på norsk bokmål, f.eks. «for en plantebasert variant». */
    rationale: z.string().min(1).optional(),
    /** Ikke-forhandlelig: confidence i [0, 1] (prinsipp 5). */
    confidence: Confidence,
    /** Ikke-forhandlelig: provenance er PÅKREVD (prinsipp 1). Ingen substitusjon uten kilde. */
    source: SourceMetadata,
    /** Hvilken pipeline-kjøring som produserte substitusjonen (valgfri kobling, jf. `Recipe`). */
    provenanceRunId: Id.optional(),
    /** Livssyklus. Har alltid påkrevd `source`, så publisering har alltid kilde. */
    status: LifecycleStatus.default("draft"),
    /** Markerer eksempel-/placeholderdata. */
    isExampleData: z.boolean().default(false),
    createdAt: IsoDateTime,
    updatedAt: IsoDateTime,
  })
  .superRefine((substitution, ctx) => {
    // Eksempeldata kan ikke publiseres (samme invariant som `Recipe`).
    if (substitution.status === "published" && substitution.isExampleData) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["status"],
        message: "Eksempeldata kan ikke ha status 'published'.",
      });
    }

    // En substitusjon som lister det samme alternativet flere ganger er misdannet.
    const seen = new Set<string>();
    substitution.alternatives.forEach((alternative, index) => {
      if (seen.has(alternative.ingredientId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["alternatives", index, "ingredientId"],
          message: "Samme erstatnings-ingrediens kan ikke oppgis flere ganger.",
        });
      }
      seen.add(alternative.ingredientId);
    });
  });
export type IngredientSubstitution = z.infer<typeof IngredientSubstitution>;
