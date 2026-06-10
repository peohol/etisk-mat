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

export const IngredientCanonicalization = z
  .object({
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
  })
  .refine((c) => c.decision !== "match_existing" || c.canonicalIngredientId !== undefined, {
    message: "decision 'match_existing' krever canonicalIngredientId.",
    path: ["canonicalIngredientId"],
  })
  .refine((c) => c.decision !== "create_new" || c.proposedNameNb !== undefined, {
    message: "decision 'create_new' krever proposedNameNb.",
    path: ["proposedNameNb"],
  })
  .refine((c) => c.decision !== "match_existing" || c.mergeConfidence >= MIN_MERGE_CONFIDENCE, {
    message: `'match_existing' krever mergeConfidence >= ${MIN_MERGE_CONFIDENCE} (ellers 'needs_review'). Ingen aggressiv merge ved lav confidence.`,
    path: ["mergeConfidence"],
  });
export type IngredientCanonicalization = z.infer<typeof IngredientCanonicalization>;
