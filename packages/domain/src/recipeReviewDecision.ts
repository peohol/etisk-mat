import { z } from "zod";
import { Id, IsoDateTime } from "./common";
import type { RecipeCandidate } from "./recipeCandidate";

/**
 * En admins review-beslutning for én oppskriftskandidat i import-køen (ADR 0082).
 *
 * Pipelinen stopper kandidater med status `needs_review` (publiseringsgaten holdt dem tilbake –
 * som regel for tynt datagrunnlag). Et menneske må avgjøre om kandidaten likevel skal godkjennes
 * for publisering eller forkastes. Beslutningen lagres i Supabase («Supabase som fasit, filer som
 * innboks», ADR 0066), slik at admin aldri trenger å redigere JSON-filer; selve kandidaten forblir
 * i fil-køen som arbeidsbenk, og en senere pipeline-kjøring effektuerer beslutningen (statusmaskinen
 * i RecipeCandidate: needs_review → reviewed/rejected).
 *
 * Én beslutning per kandidat (`candidateId`) – en ny avgjørelse ERSTATTER den forrige (upsert).
 */
export const RecipeReviewDecisionType = z.enum([
  "approved", // godkjent for publisering (admin overstyrer publiseringsgaten)
  "rejected", // forkastet (manuell beslutning)
]);
export type RecipeReviewDecisionType = z.infer<typeof RecipeReviewDecisionType>;

export const RecipeReviewDecision = z.object({
  id: Id,
  /** RecipeCandidate-id-en som vurderes (UUID i produksjon). Tekst-referanse til fil-køen, ikke FK. */
  candidateId: Id,
  decision: RecipeReviewDecisionType,
  /** Hvem som tok avgjørelsen (admin-identitet; valgfri mens admin er uautentisert). */
  reviewedBy: z.string().min(1).optional(),
  notes: z.string().min(1).optional(),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type RecipeReviewDecision = z.infer<typeof RecipeReviewDecision>;

/** Tidspunktene da oppskriften begynte på en ny versjon: kilden ble hentet på nytt, eller den var ferdig og kjøres igjen. */
export type RecipeVersionStarts = Pick<RecipeCandidate, "sourceRefetchedAt" | "reworkStartedAt">;

/**
 * Ble beslutningen tatt om en tidligere versjon av oppskriften? En godkjenning som alt har publisert en versjon, skal
 * ikke også publisere den neste utenom gaten (#794).
 */
export function decidedForEarlierVersion(
  decision: Pick<RecipeReviewDecision, "updatedAt">,
  candidate: RecipeVersionStarts | undefined,
): boolean {
  const decidedAt = Date.parse(decision.updatedAt);
  return [candidate?.sourceRefetchedAt, candidate?.reworkStartedAt].some(
    (startedAt) => startedAt !== undefined && decidedAt < Date.parse(startedAt),
  );
}

/** Beslutningene som fortsatt gjelder. Utdaterte rader blir stående til en ny beslutning erstatter dem. */
export function currentRecipeReviewDecisions(
  decisions: readonly RecipeReviewDecision[],
  candidates: readonly (RecipeVersionStarts & Pick<RecipeCandidate, "id">)[],
): RecipeReviewDecision[] {
  const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  return decisions.filter(
    (decision) => !decidedForEarlierVersion(decision, byId.get(decision.candidateId)),
  );
}

/**
 * Kandidat-id-er som fortsatt venter på review: de i `candidateIds` som ikke har en beslutning ennå.
 * Ren funksjon – brukes til å bygge admin-køen (filer = innboks, Supabase = fasit).
 */
export function pendingReviewCandidateIds(
  candidateIds: readonly string[],
  decisions: readonly RecipeReviewDecision[],
): string[] {
  const decided = new Set(decisions.map((decision) => decision.candidateId));
  return candidateIds.filter((id) => !decided.has(id));
}
