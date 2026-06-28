/**
 * Brukerrettede etiketter for admin-flatene. Admin styrer ingredienser og oppskrifter – ikke
 * systemets indre. Derfor oversetter vi rå statuser/koder til klar norsk bokmål her, ett sted,
 * slik at sidene aldri viser interne strenger som «needs_review» eller «evidence_gathered».
 */

export type PillTone = "neutral" | "info" | "success" | "warning" | "danger";

interface LabelWithTone {
  label: string;
  tone: PillTone;
}

/** Status på en oppskriftskandidat i pipelinen (rå pipeline-status → menneskespråk). */
const CANDIDATE_STATUS: Record<string, LabelWithTone> = {
  inbox: { label: "I innboks", tone: "neutral" },
  extracted: { label: "Under arbeid", tone: "neutral" },
  standardized: { label: "Under arbeid", tone: "neutral" },
  parsed: { label: "Under arbeid", tone: "neutral" },
  deduped: { label: "Under arbeid", tone: "neutral" },
  canonicalized: { label: "Under arbeid", tone: "neutral" },
  evidence_gathered: { label: "Under arbeid", tone: "neutral" },
  // Parkert admin-kø: retten er for tynn til en skår og venter på at admin fyller inn
  // ingrediensdata (ADR 0093). Ikke et selvgående steg – derfor advarselstone, ikke nøytral.
  blocked_on_ingredients: { label: "Mangler ingrediensdata", tone: "warning" },
  needs_review: { label: "Til vurdering", tone: "warning" },
  rejected: { label: "Forkastet", tone: "danger" },
  published: { label: "Publisert", tone: "success" },
};

export function candidateStatusLabel(status: string): LabelWithTone {
  return CANDIDATE_STATUS[status] ?? { label: "Under arbeid", tone: "neutral" };
}

/** Admins beslutning om en oppskrift. */
export const RECIPE_DECISION_LABEL: Record<string, string> = {
  approved: "Godkjent for publisering",
  rejected: "Forkastet",
};

/** Admins beslutning om et nytt ingrediens-utkast. */
export const INGREDIENT_DECISION_LABEL: Record<string, string> = {
  approved_new: "Godkjent som ny",
  matched_existing: "Slått sammen",
  rejected: "Avvist",
};

/** Status på en oppskrift admin har sendt inn i innboksen. */
export const SUBMISSION_STATUS_LABEL: Record<string, string> = {
  inbox: "I innboks",
  queued: "Sendt til behandling",
  discarded: "Forkastet",
};
