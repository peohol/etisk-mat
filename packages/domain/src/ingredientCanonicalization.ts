import { z } from "zod";
import { Confidence, Id } from "./common";
import { IngredientCategory } from "./ingredient";

/**
 * Resultatet fra kanoniserings-agenten: skal en uttrukket ingrediensreferanse knyttes til en
 * EKSISTERENDE kanonisk ingrediens, opprettes som NY, eller sendes til manuell review?
 *
 * Bevisst todelt strategi (jf. agentarkitekturen): en streng maskinregel normaliserer tegnsetting,
 * bøyning og språkvarianter, og deretter foreslår modellen en semantisk merge-kandidat MED terskel.
 * Nakne LLM-merger uten terskler ville ødelagt ingrediensdatabasen, så `match_existing` krever en
 * `mergeConfidence` over en eksplisitt grense; ellers må avgjørelsen være `needs_review`.
 */

/** Laveste `mergeConfidence` som tillater en automatisk match mot eksisterende ingrediens. */
export const MIN_MERGE_CONFIDENCE = 0.7;

/** Avgjørelse fra kanoniserings-agenten. */
export const CanonicalizationDecision = z.enum([
  "match_existing",
  "create_new",
  "needs_review",
]);
export type CanonicalizationDecision = z.infer<typeof CanonicalizationDecision>;

const IngredientCanonicalizationBase = z.object({
  decision: CanonicalizationDecision,
  /** Settes ved `match_existing`: id til den eksisterende kanoniske ingrediensen. */
  canonicalIngredientId: Id.optional(),
  /** Foreslått kanonisk navn på norsk bokmål (særlig ved `create_new`). */
  proposedNameNb: z.string().min(1).optional(),
  /** Aliaser/synonymer som bør legges til (f.eks. "vårløk"/"spring onion"). */
  aliasesToAdd: z.array(z.string().min(1)).default([]),
  /** Foreslåtte kategorier for ingrediensen. */
  categories: z.array(IngredientCategory).default([]),
  /** Normalisert form/tilstand når det er ernæringsmessig/funksjonelt viktig (f.eks. "revet", "tørket"). */
  stateNormalization: z.string().min(1).optional(),
  /** Merge-confidence i [0, 1]. */
  mergeConfidence: Confidence,
  /** Kort begrunnelse for avgjørelsen (norsk bokmål). */
  mergeReason: z.string().min(1),
  /** Flagg som bør utløse menneskelig review (f.eks. mulig feilidentitet). */
  reviewFlags: z.array(z.string().min(1)).default([]),
});

/**
 * Bygger et `IngredientCanonicalization`-skjema med en eksplisitt merge-terskel.
 *
 * Terskelen håndheves PÅ VALIDERING (ikke bare i prompten): en `match_existing` med
 * `mergeConfidence` under `minMergeConfidence` avvises, slik at en kaller som krever en strengere
 * grense (f.eks. 0.9) faktisk får den håndhevet. Standard er `MIN_MERGE_CONFIDENCE`.
 */
export function ingredientCanonicalizationSchema(
  minMergeConfidence: number = MIN_MERGE_CONFIDENCE,
) {
  return IngredientCanonicalizationBase.refine(
    (c) => c.decision !== "match_existing" || c.canonicalIngredientId !== undefined,
    { message: "decision 'match_existing' krever canonicalIngredientId.", path: ["canonicalIngredientId"] },
  )
    .refine((c) => c.decision !== "create_new" || c.proposedNameNb !== undefined, {
      message: "decision 'create_new' krever proposedNameNb.",
      path: ["proposedNameNb"],
    })
    .refine((c) => c.decision !== "match_existing" || c.mergeConfidence >= minMergeConfidence, {
      message: `'match_existing' krever mergeConfidence >= ${minMergeConfidence} (ellers 'needs_review'). Ingen aggressiv merge ved lav confidence.`,
      path: ["mergeConfidence"],
    });
}

/** Standard kanoniseringsskjema med domeneterskelen `MIN_MERGE_CONFIDENCE`. */
export const IngredientCanonicalization = ingredientCanonicalizationSchema();
export type IngredientCanonicalization = z.infer<typeof IngredientCanonicalizationBase>;
