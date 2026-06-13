import { z } from "zod";
import { Id } from "./common";
import { ScoreDimension } from "./score";

/**
 * Resultatet av fagagent-/bevisinnsamlingssteget for ÉN oppskrift (ADR 0052 steg 9 / ADR 0057).
 *
 * Bevisst en DEKNINGSRAPPORT, ikke selve bevisene: de fulle `EvidenceItem`-ene bor i sine egne
 * modeller (f.eks. Matvaretabellen-importen) og refereres med id. Rapporten sier, per ingrediens
 * og dimensjon, om vi har kildebelegg – og gjør hullene (ingredienser uten godkjent kilde)
 * eksplisitte, slik at skårings- og publiseringsstegene aldri later som om udekkede ingredienser
 * er vurdert. Ingenting her er en påstand uten kilde: udekkede ingredienser får tom evidens.
 */

/** Dekning for én (ingrediens × dimensjon). */
export const IngredientEvidenceCoverage = z
  .object({
    ingredientId: Id,
    ingredientName: z.string().min(1),
    dimension: ScoreDimension,
    /** true når minst ett `EvidenceItem` fra en godkjent kilde dekker ingrediensen. */
    covered: z.boolean(),
    /** EvidenceItem-id-ene som dekker ingrediensen (tom ved hull). */
    evidenceIds: z.array(Id).default([]),
    /** Godkjent kilde som ga dekningen (utelatt ved hull). */
    sourceRecordId: Id.optional(),
    /** Kort merknad, særlig hvorfor en ingrediens er udekket. */
    note: z.string().min(1).optional(),
  })
  .superRefine((coverage, ctx) => {
    if (coverage.covered && coverage.evidenceIds.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["evidenceIds"],
        message: "covered=true krever minst ett evidenceId.",
      });
    }
    if (!coverage.covered && coverage.evidenceIds.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["covered"],
        message: "evidenceIds satt, men covered=false.",
      });
    }
  });
export type IngredientEvidenceCoverage = z.infer<typeof IngredientEvidenceCoverage>;

export const RecipeEvidenceGatheringResult = z
  .object({
    recipeId: Id,
    /** Dimensjonen som ble samlet inn (v1: health/ernæring). */
    dimension: ScoreDimension,
    /** Én rad per distinkt ingrediens i oppskriften. */
    coverage: z.array(IngredientEvidenceCoverage).min(1),
    coveredCount: z.number().int().min(0),
    gapCount: z.number().int().min(0),
  })
  .superRefine((result, ctx) => {
    const covered = result.coverage.filter((entry) => entry.covered).length;
    const gaps = result.coverage.length - covered;
    if (result.coveredCount !== covered) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["coveredCount"],
        message: `coveredCount (${result.coveredCount}) stemmer ikke med antall dekkede (${covered}).`,
      });
    }
    if (result.gapCount !== gaps) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["gapCount"],
        message: `gapCount (${result.gapCount}) stemmer ikke med antall hull (${gaps}).`,
      });
    }
    const seen = new Set<string>();
    result.coverage.forEach((entry, index) => {
      if (seen.has(entry.ingredientId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["coverage", index, "ingredientId"],
          message: `Duplikat dekningsrad for ${entry.ingredientId} – én per ingrediens.`,
        });
      }
      seen.add(entry.ingredientId);
      if (entry.dimension !== result.dimension) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["coverage", index, "dimension"],
          message: `dimension må være "${result.dimension}" for alle radene.`,
        });
      }
    });
  });
export type RecipeEvidenceGatheringResult = z.infer<typeof RecipeEvidenceGatheringResult>;
