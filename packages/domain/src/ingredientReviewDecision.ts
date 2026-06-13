import { z } from "zod";
import { Id, IsoDateTime } from "./common";

/**
 * En admins review-beslutning for én ingrediens i import-køen (ADR 0062).
 *
 * Pipelinen produserer ingrediens-utkast (create_new) og usikre kanoniseringer som et menneske må
 * vurdere. Beslutningen lagres i Supabase («Supabase som fasit, filer som innboks»), slik at admin
 * aldri trenger å redigere JSON-filer. Selve ingrediensene/oppskriftene forblir i fil-køen som
 * arbeidsbenk; denne posten er admins avgjørelse om hver enkelt.
 *
 * Én beslutning per ingrediens (`ingredientId`) – en ny avgjørelse ERSTATTER den forrige (upsert).
 */
export const IngredientReviewDecisionType = z.enum([
  "approved_new", // godkjent som en ny kanonisk ingrediens
  "matched_existing", // skal slås sammen med en eksisterende kanonisk ingrediens
  "rejected", // forkastet (ikke en reell ingrediens / feil)
]);
export type IngredientReviewDecisionType = z.infer<typeof IngredientReviewDecisionType>;

export const IngredientReviewDecision = z
  .object({
    id: Id,
    /** Pipeline-utkastets ingrediens-id som vurderes (f.eks. "ing-vann"). Tekst-referanse, ikke FK. */
    ingredientId: Id,
    decision: IngredientReviewDecisionType,
    /** Kanonisk ingrediens å slå sammen med (påkrevd ved `matched_existing`). */
    matchedIngredientId: Id.optional(),
    /** Hvem som tok avgjørelsen (admin-identitet; valgfri mens admin er uautentisert). */
    reviewedBy: z.string().min(1).optional(),
    notes: z.string().min(1).optional(),
    createdAt: IsoDateTime,
    updatedAt: IsoDateTime,
  })
  .superRefine((decision, ctx) => {
    if (decision.decision === "matched_existing" && decision.matchedIngredientId === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["matchedIngredientId"],
        message: "decision 'matched_existing' krever matchedIngredientId.",
      });
    }
    if (decision.decision !== "matched_existing" && decision.matchedIngredientId !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["matchedIngredientId"],
        message: "matchedIngredientId kan kun settes ved 'matched_existing'.",
      });
    }
  });
export type IngredientReviewDecision = z.infer<typeof IngredientReviewDecision>;

/**
 * Ingrediens-id-er som fortsatt venter på review: de i `candidateIngredientIds` som ikke har en
 * beslutning ennå. Ren funksjon – brukes til å bygge admin-køen (filer = innboks, Supabase = fasit).
 */
export function pendingReviewIngredientIds(
  candidateIngredientIds: readonly string[],
  decisions: readonly IngredientReviewDecision[],
): string[] {
  const decided = new Set(decisions.map((decision) => decision.ingredientId));
  return candidateIngredientIds.filter((id) => !decided.has(id));
}
