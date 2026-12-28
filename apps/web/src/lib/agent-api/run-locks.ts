import "server-only";
import { createHash } from "node:crypto";
import { REFETCH_ORDER_PREFIX, refetchOrderId } from "@etisk-mat/domain";
import { candidateById, loadCandidateRecipe } from "@/data/recipe-review";
import { loadReviewIssuesForCandidate } from "@/data/review-issue";
import { getRecipeRerunRequestStore } from "@/lib/supabase/recipe-rerun-requests";

/**
 * Radene i `recipe_rerun_requests`: én per oppskrift (ADR 0181) eller innsending (ADR 0188) det er bedt om
 * en kjøring for. Det som ble bestilt sammen, har samme `requestedAt`. Hva de betyr for en kjøring, avgjøres
 * i `pipeline-run.ts`.
 */

export const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

/** Prefikset som skiller innsendinger fra oppskrifter i kjøringslåsen. */
const SUBMISSION_LOCK_PREFIX = "submission:";
/** En innsending som ikke er tatt inn så lenge etter bestillingen, viser at kjøringen feilet. */
const INTAKE_DEADLINE_HOURS = 2;
export const intakeDeadline = () => hoursAgo(INTAKE_DEADLINE_HOURS);

export interface RunRequest {
  type: "recipe" | "submission";
  id: string;
  baseline: string;
  requestedAt: string;
}

/** Bestilte gjenstander etter `sinceIso`, nyeste først. Tom uten lager. Kaster ved lagringsfeil. */
export async function listRunRequests(sinceIso: string): Promise<RunRequest[]> {
  const rows = (await getRecipeRerunRequestStore()?.listSince(sinceIso)) ?? [];
  return rows.flatMap(({ candidateId, baseline, requestedAt }) => {
    // Bestillingen av ny henting står ved siden av oppskriftens egen låsrad, og er ikke et eget mål.
    if (candidateId.startsWith(REFETCH_ORDER_PREFIX)) return [];
    const isSubmission = candidateId.startsWith(SUBMISSION_LOCK_PREFIX);
    return {
      type: isSubmission ? "submission" : "recipe",
      id: isSubmission ? candidateId.slice(SUBMISSION_LOCK_PREFIX.length) : candidateId,
      baseline,
      requestedAt,
    };
  });
}

/** Låsraden for en innsending. Innholdet endres ikke, så fingeravtrykket er fast. */
export const submissionLockRow = (submissionId: string) => ({
  candidateId: `${SUBMISSION_LOCK_PREFIX}${submissionId}`,
  baseline: createHash("sha256").update(`intake:${submissionId}`).digest("hex"),
});

/**
 * Låsraden for en oppskrift. Skal kilden hentes på nytt (`refetch`), følger bestillingen med i en egen rad som
 * `refetch-ordered` leser. Låsraden er den samme for begge, så to bestillinger av samme oppskrift aldri går.
 */
export const recipeLockRows = (
  candidateId: string,
  {
    refetch = false,
    rereadUnchanged = false,
  }: { refetch?: boolean; rereadUnchanged?: boolean } = {},
) => {
  const lock = { candidateId, baseline: candidateBaseline(candidateId) };
  return refetch
    ? [lock, { ...lock, candidateId: refetchOrderId(candidateId, rereadUnchanged) }]
    : [lock];
};

/**
 * Fingeravtrykk av oppskriftens filer i fil-køen: kandidatens status, oppskriften og problemlista.
 * Statusen er med fordi en kjøring kan ta i bruk en beslutning uten å røre oppskrift eller problemer
 * (forkasting endrer bare kandidatens status). For en oppskrift til vurdering er tidspunktet også med: en
 * kjøring som gir samme utfall uten problemer i lista, ville ellers sett ut som den fortsatt pågår. Det
 * samme gjelder en sjekk av kilden der siden var uendret.
 */
export function candidateBaseline(candidateId: string): string {
  const candidate = candidateById(candidateId);
  const hash = createHash("sha256").update(JSON.stringify(candidate?.status ?? null));
  if (candidate?.status === "needs_review") hash.update(candidate.statusChangedAt ?? "");
  if (candidate?.sourceCheckedAt) hash.update(candidate.sourceCheckedAt);
  return hash
    .update("|")
    .update(JSON.stringify(loadCandidateRecipe(candidateId) ?? null))
    .update("|")
    .update(JSON.stringify(loadReviewIssuesForCandidate(candidateId)))
    .digest("hex");
}
