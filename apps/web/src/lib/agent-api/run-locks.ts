import "server-only";
import { createHash } from "node:crypto";
import { candidateById, loadCandidateRecipe } from "@/data/recipe-review";
import { loadReviewIssuesForCandidate } from "@/data/review-issue";
import { getRecipeRerunRequestStore } from "@/lib/supabase/recipe-rerun-requests";

/**
 * Kjøringslåsene i `recipe_rerun_requests`: én rad per oppskrift (ADR 0181) eller innsending (ADR 0188)
 * det er bedt om en kjøring for. Her leses de; de tas i `pipeline-run.ts`.
 */

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

/** Prefikset som skiller innsendinger fra oppskrifter i kjøringslåsen. */
const SUBMISSION_LOCK_PREFIX = "submission:";
/** Hvor lenge en bedt kjøring låser innsendingen. */
const IMPORT_LOCK_HOURS = 2;

export const submissionLockSince = () => hoursAgo(IMPORT_LOCK_HOURS);

/** Låsraden for en innsending. Innholdet endres ikke, så fingeravtrykket er fast. */
export const submissionLockRow = (submissionId: string) => ({
  candidateId: `${SUBMISSION_LOCK_PREFIX}${submissionId}`,
  baseline: createHash("sha256").update(`intake:${submissionId}`).digest("hex"),
});

/** Siste bedte kjøring per innsending etter `sinceIso`. Kaster ved lagringsfeil. */
export async function submissionRunRequests(sinceIso: string): Promise<Map<string, string>> {
  const requested = new Map<string, string>();
  for (const request of (await getRecipeRerunRequestStore()?.listSince(sinceIso)) ?? []) {
    if (!request.candidateId.startsWith(SUBMISSION_LOCK_PREFIX)) continue;
    const id = request.candidateId.slice(SUBMISSION_LOCK_PREFIX.length);
    if (!requested.has(id)) requested.set(id, request.requestedAt);
  }
  return requested;
}

/** Hvor lenge en forespurt kjøring låser oppskriften hvis filene ikke endres (kjøringen feilet). */
export const RERUN_LOCK_HOURS = 12;

/** Eldste tidspunkt en forespurt kjøring fortsatt låser fra. */
export function rerunLockSince(): string {
  return hoursAgo(RERUN_LOCK_HOURS);
}

/**
 * Fingeravtrykk av oppskriftens filer i fil-køen: kandidatens status, oppskriften og problemlista.
 * Statusen er med fordi en kjøring kan ta i bruk en beslutning uten å røre oppskrift eller problemer
 * (forkasting endrer bare kandidatens status) – ellers ville låsen stått i 12 timer etter merget PR.
 */
export function candidateBaseline(candidateId: string): string {
  return createHash("sha256")
    .update(JSON.stringify(candidateById(candidateId)?.status ?? null))
    .update("|")
    .update(JSON.stringify(loadCandidateRecipe(candidateId) ?? null))
    .update("|")
    .update(JSON.stringify(loadReviewIssuesForCandidate(candidateId)))
    .digest("hex");
}

/**
 * Oppskrifter med en pågående kjøring (ADR 0181): en ny kjøring er bedt om, og oppskriftens filer er
 * uendret siden (kjørings-PR-en er ikke merget). Kjøringen lager problemlista på nytt, så en løsning
 * lagret imens ville verken blitt tatt med eller fanget opp etterpå. Kart fra kandidat til tidspunkt.
 * Kaster ved lagringsfeil.
 */
export const rerunsInProgress = () => unchangedSinceRequest(rerunLockSince());

/**
 * Oppskrifter der det er bedt om en kjøring etter `sinceIso`, og filene er like siden. Eldre enn låsen
 * (`rerunLockSince`) betyr det at kjøringen ikke ga noe resultat.
 */
export async function unchangedSinceRequest(sinceIso: string): Promise<Map<string, string>> {
  const store = getRecipeRerunRequestStore();
  if (!store) return new Map();
  const running = new Map<string, string>();
  // Bare den nyeste forespørselen per oppskrift teller (listen er nyeste først): en eldre rad skal ikke
  // låse igjen hvis filene skulle gå tilbake til et tidligere fingeravtrykk.
  const seen = new Set<string>();
  for (const request of await store.listSince(sinceIso)) {
    // Låser for innsendinger (trinn E, ADR 0188) deler tabellen, men gjelder ingen oppskrift.
    if (request.candidateId.startsWith(SUBMISSION_LOCK_PREFIX)) continue;
    if (seen.has(request.candidateId)) continue;
    seen.add(request.candidateId);
    if (request.baseline === candidateBaseline(request.candidateId)) {
      running.set(request.candidateId, request.requestedAt);
    }
  }
  return running;
}
