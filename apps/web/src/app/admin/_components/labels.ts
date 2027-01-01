/**
 * Brukerrettede etiketter for admin-flatene. Admin styrer ingredienser og oppskrifter – ikke
 * systemets indre. Derfor oversetter vi rå statuser/koder til klar norsk bokmål her, ett sted,
 * slik at sidene aldri viser interne strenger som «needs_review» eller «evidence_gathered».
 */

import {
  INGREDIENT_CATEGORY_LABELS_NB,
  type AgentTaskKind,
  type ClarificationScope,
  type IngredientGapDimension,
} from "@etisk-mat/domain";
import {
  groupRecipeDataGaps,
  type RecipeDataGap,
  type RecipeReadinessDimension,
} from "@/data/ingredient-gaps-core";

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

/** Status på en oppskrift admin har sendt inn i innboksen. */
export const SUBMISSION_STATUS_LABEL: Record<string, string> = {
  inbox: "I innboks",
  queued: "Sendt til behandling",
  discarded: "Forkastet",
};

/** Datadimensjonene for en ingrediens, i hverdagsspråk. */
export const GAP_DIMENSION_LABEL: Record<IngredientGapDimension, string> = {
  nutrition: "Næring",
  environment: "Miljø",
  welfare: "Dyrevelferd",
  price: "Pris",
};

/** Hva som mangler før en oppskrift er publiseringsklar (ADR 0190): områdene pluss vekt og porsjoner. */
const READINESS_GAP_LABEL: Record<RecipeReadinessDimension, string> = {
  ...GAP_DIMENSION_LABEL,
  weight: "Vekt (mengden kan ikke regnes om til gram)",
  servings: "Antall porsjoner",
};

/** Åpne datahull i en oppskrift, én linje per område («Pris: Miso, Basilikum»). */
export function describeRecipeDataGaps(gaps: readonly RecipeDataGap[]): string[] {
  return groupRecipeDataGaps(gaps).map(
    ({ dimension, names }) => `${READINESS_GAP_LABEL[dimension]}: ${names.join(", ")}`,
  );
}

/** Hva slags arbeid en avgjørelse gjelder for (agentoppgavetyper i hverdagsspråk). */
const TASK_KIND_LABEL: Record<AgentTaskKind, string> = {
  fill_gap: "utfylling av manglende data",
  review_ingredient: "vurdering av nye ingredienser",
  resolve_recipe_issue: "spørsmål i oppskrifter",
  import_recipe: "nye oppskrifter",
  quality_check: "kontroll",
  review_recipe: "vurdering av oppskrifter",
};

/**
 * Hva en avgjørelse gjelder for, som korte linjer i hverdagsspråk («Ingredienser: vaniljeekstrakt»,
 * «Område: pris»). `nameFor` gir et lesbart navn for en ingrediens-id eller slug.
 */
export function describeClarificationScope(
  scope: ClarificationScope,
  nameFor: (ingredient: string) => string = (ingredient) => ingredient,
): string[] {
  const join = (values: string[]) => values.join(", ");
  return [
    scope.ingredients ? `Ingredienser: ${join(scope.ingredients.map(nameFor))}` : null,
    scope.categories
      ? `Ingredienskategorier: ${join(scope.categories.map((category) => INGREDIENT_CATEGORY_LABELS_NB[category].toLowerCase()))}`
      : null,
    scope.dimensions
      ? `Område: ${join(scope.dimensions.map((dimension) => GAP_DIMENSION_LABEL[dimension].toLowerCase()))}`
      : null,
    scope.taskKinds
      ? `Arbeid: ${join(scope.taskKinds.map((kind) => TASK_KIND_LABEL[kind]))}`
      : null,
  ].filter((line): line is string => line !== null);
}
