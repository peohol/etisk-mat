import { reviewIssueGateLabel, type ReviewIssue } from "@etisk-mat/domain";
import type { CandidateIngredientNames } from "./recipe-review";

/**
 * Navngir review-problemene i admin-flaten (repo-eier-tilbakemelding): i stedet for «Mangler
 * dyrevelferdsdata (linje 2)» og «Ingrediensen på linje 2 er animalsk» skrives «Fetaost – mangler
 * dyrevelferdsdata» og «Fetaost er animalsk». Rene funksjoner; når ingrediensnavnet ikke kan slås opp
 * (ukjent utkast), faller de tilbake til den opprinnelige linjebaserte teksten.
 */

/** Slår opp ingrediensnavnet et problem gjelder (via linjeposisjon, ev. ingrediens-id). */
export function resolveIssueIngredientName(
  issue: ReviewIssue,
  names: CandidateIngredientNames,
): string | undefined {
  if (issue.linePosition !== undefined) {
    const byLine = names.byLinePosition.get(issue.linePosition);
    if (byLine) return byLine;
  }
  if (issue.ingredientId !== undefined) return names.byIngredientId.get(issue.ingredientId);
  return undefined;
}

/** Overskrift: «Fetaost – mangler dyrevelferdsdata». Uten navn: den vanlige gate-etiketten. */
export function reviewIssueHeadline(issue: ReviewIssue, ingredientName?: string): string {
  const base = reviewIssueGateLabel(issue);
  if (!ingredientName) return base;
  // Dropp «(linje N)»-halen når vi kan navngi ingrediensen, og gjør etiketten til en liten setning.
  const withoutLine = base.replace(/\s*\(linje \d+\)\s*$/u, "");
  const lowered = withoutLine.charAt(0).toLowerCase() + withoutLine.slice(1);
  return `${ingredientName} – ${lowered}`;
}

/** Forklaring: «Ingrediensen på linje N» byttet ut med ingrediensnavnet («Fetaost er animalsk …»). */
export function reviewIssueExplanationText(issue: ReviewIssue, ingredientName?: string): string {
  if (!ingredientName) return issue.explanation;
  return issue.explanation.replace(/Ingrediensen på linje \d+/gu, ingredientName);
}
