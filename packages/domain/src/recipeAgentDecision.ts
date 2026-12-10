import { z } from "zod";

/**
 * Agentkontroll av oppskrifter som venter på vurdering (ADR 0187, adminavvikling trinn D).
 *
 * Publiseringsgaten (`evaluatePublication`) er eneste vei til publisering for agentene: en oppskrift
 * publiseres når problemene er løst (trinn C) og en ny kjøring består gaten. Agentene kan derfor bare
 * FORKASTE en oppskrift som ikke kan bli god nok, med en av de faste grunnene under, og bare etter
 * uavhengig kontroll. Å publisere tross åpne blokkere er et menneskelig valg (avklaringskøen).
 */

/** Statusene en agent kan avgjøre: venter på vurdering, eller holdt tilbake for tynt grunnlag. */
export const AGENT_DECIDABLE_CANDIDATE_STATUSES = [
  "needs_review",
  "blocked_on_ingredients",
] as const;
export type AgentDecidableCandidateStatus = (typeof AGENT_DECIDABLE_CANDIDATE_STATUSES)[number];

export function isAgentDecidableCandidateStatus(
  status: string,
): status is AgentDecidableCandidateStatus {
  return (AGENT_DECIDABLE_CANDIDATE_STATUSES as readonly string[]).includes(status);
}

/** Faste grunner for å forkaste en oppskrift. Fritekst står i begrunnelsen, aldri i grunnen. */
export const RecipeRejectionReason = z.enum([
  /** Kilden oppgir ingen mengder (sjekkes av koden: ingen linje har mengde). */
  "no_quantities",
  /** Samme rett finnes allerede publisert (koden sjekker at oppskriften finnes og er en annen). */
  "duplicate",
  /** Teksten er ikke en oppskrift (artikkel, liste, teknikk uten rett …). */
  "not_a_recipe",
  /** Kilden kan ikke brukes (lisens, ufullstendig eller uleselig side). */
  "source_unusable",
  /** Retten passer ikke på plattformen (f.eks. utrygg tilberedning). */
  "unsuitable",
]);
export type RecipeRejectionReason = z.infer<typeof RecipeRejectionReason>;

/** Klarspråk for redaktøren og revisjonssporet. */
export const RECIPE_REJECTION_REASON_LABELS_NB: Record<RecipeRejectionReason, string> = {
  no_quantities: "Kilden oppgir ingen mengder",
  duplicate: "Samme rett finnes allerede",
  not_a_recipe: "Ikke en oppskrift",
  source_unusable: "Kilden kan ikke brukes",
  unsuitable: "Passer ikke på plattformen",
};

/** Antall ingredienslinjer med og uten mengde. */
export function quantityCoverage(lines: readonly { displayQuantity?: number | null }[]): {
  lines: number;
  withQuantity: number;
} {
  return {
    lines: lines.length,
    withQuantity: lines.filter((line) => typeof line.displayQuantity === "number").length,
  };
}

/** Stemmer grunnen «ingen mengder» med oppskriften? Krever minst én linje og ingen med mengde. */
export function hasNoQuantities(lines: readonly { displayQuantity?: number | null }[]): boolean {
  const coverage = quantityCoverage(lines);
  return coverage.lines > 0 && coverage.withQuantity === 0;
}

/** Notatet beslutningen lagres med: fast grunn først, så begrunnelsene. */
export function agentRejectionNotes(input: {
  reason: RecipeRejectionReason;
  rationale: string;
  review: string;
  duplicateOf?: string;
}): string {
  const duplicate = input.duplicateOf ? ` (samme som ${input.duplicateOf})` : "";
  return `[Agentkontroll: ${RECIPE_REJECTION_REASON_LABELS_NB[input.reason]}${duplicate}] ${input.rationale} Kontroll: ${input.review}`.slice(
    0,
    4000,
  );
}

const AGENT_NOTES_PATTERN = /^\[Agentkontroll: ([^\]]+)\]\s*([\s\S]*)$/;

/**
 * Leser notatet til en forkasting fra agentkontrollen tilbake (motsatt av `agentRejectionNotes`), så
 * redaktøren kan se grunnen og begrunnelsen hver for seg. `null` når notatet ikke er agentens.
 */
export function parseAgentRejectionNotes(
  notes: string | null | undefined,
): { reason: string; rationale: string; review: string | null } | null {
  const match = notes ? AGENT_NOTES_PATTERN.exec(notes) : null;
  if (!match) return null;
  const body = match[2] ?? "";
  const reviewAt = body.lastIndexOf(" Kontroll: ");
  return reviewAt >= 0
    ? {
        reason: match[1] ?? "",
        rationale: body.slice(0, reviewAt).trim(),
        review: body.slice(reviewAt + " Kontroll: ".length).trim() || null,
      }
    : { reason: match[1] ?? "", rationale: body.trim(), review: null };
}
