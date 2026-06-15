import type { RecipeReviewDecision } from "@etisk-mat/domain";

/**
 * Realiserer admins OPPSKRIFTS-review-beslutninger (ADR 0082) på fil-køen: den RENE planleggeren.
 *
 * «Supabase som fasit, filer som innboks»: admins godkjenn/forkast-beslutninger bor i Supabase, mens
 * oppskriftskandidatene bor i fil-køen. Denne funksjonen tar begge deler og regner ut HVA som må skje –
 * uten å røre filsystem eller nettverk – så den er fullt testbar. CLI-laget gjør selve I/O-en.
 *
 *   - approved → kandidaten publiseres: needs_review → reviewed → published, og oppskriftsutkastet
 *                får status `published` med skårene påført (samme som auto-publiseringen i review-steget).
 *   - rejected → kandidaten forkastes: needs_review → rejected, arkivert som RejectedCandidate (manual).
 *
 * Beslutninger for kandidater som IKKE lenger står til vurdering (allerede anvendt, forkastet eller
 * ukjent id) hoppes over, så jobben er idempotent.
 */

/** En kandidat redusert til det planleggeren trenger: id, status og oppskrift-id. */
export interface RecipeCandidateRef {
  id: string;
  status: string;
  recipeId?: string;
}

export interface RecipeReviewApplicationPlan {
  /** Kandidater som skal publiseres (godkjent + står til vurdering). */
  publish: { candidateId: string; recipeId: string }[];
  /** Kandidater som skal forkastes (avvist + står til vurdering). */
  reject: { candidateId: string; notes?: string }[];
  /** Ikke-blokkerende advarsler. */
  warnings: string[];
  /** Beslutninger som ble hoppet over, med grunn. */
  skipped: { candidateId: string; reason: string }[];
}

export interface PlanRecipeReviewApplicationInput {
  /** Kandidatene i fil-køen, redusert til id/status/recipeId. */
  candidates: readonly RecipeCandidateRef[];
  /** Admins beslutninger (Supabase). */
  decisions: readonly RecipeReviewDecision[];
}

export function planRecipeReviewApplication(
  input: PlanRecipeReviewApplicationInput,
): RecipeReviewApplicationPlan {
  const byId = new Map(input.candidates.map((candidate) => [candidate.id, candidate]));
  const publish: { candidateId: string; recipeId: string }[] = [];
  const reject: { candidateId: string; notes?: string }[] = [];
  const warnings: string[] = [];
  const skipped: { candidateId: string; reason: string }[] = [];

  for (const decision of input.decisions) {
    const candidate = byId.get(decision.candidateId);
    if (!candidate) {
      skipped.push({
        candidateId: decision.candidateId,
        reason: "ukjent kandidat (allerede anvendt eller fjernet)",
      });
      continue;
    }
    if (candidate.status !== "needs_review") {
      skipped.push({
        candidateId: decision.candidateId,
        reason: `står ikke til vurdering (status «${candidate.status}»)`,
      });
      continue;
    }
    if (decision.decision === "approved") {
      if (!candidate.recipeId) {
        skipped.push({ candidateId: decision.candidateId, reason: "kandidaten mangler recipeId" });
        warnings.push(
          `Godkjenning av ${decision.candidateId} hoppet over: kandidaten har ingen knyttet oppskrift.`,
        );
        continue;
      }
      publish.push({ candidateId: decision.candidateId, recipeId: candidate.recipeId });
    } else {
      reject.push({
        candidateId: decision.candidateId,
        ...(decision.notes ? { notes: decision.notes } : {}),
      });
    }
  }

  return { publish, reject, warnings, skipped };
}
