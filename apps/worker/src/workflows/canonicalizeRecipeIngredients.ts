import {
  MIN_MERGE_CONFIDENCE,
  recipeCanonicalizationResultSchema,
  type RecipeCanonicalizationResult,
} from "@etisk-mat/domain";
import {
  PROMPT_VERSIONS,
  recipeCanonicalizationPrompt,
  type CanonicalIngredientCandidate,
  type RecipeCanonicalizationReference,
} from "@etisk-mat/prompts";
import { runAgent, type ModelClient, type RunAgentResult } from "@etisk-mat/agents";
import type { PlannedWorkflow } from "./types";

/**
 * Batch-kanonisering av ALLE ingrediensreferansene i én oppskrift (ADR 0052 steg 8 / ADR 0056).
 *
 * Samme frakoblede mønster som de øvrige workflowene: prompt fra `@etisk-mat/prompts`, kjøring via
 * `runAgent` med injisert `ModelClient`, og validering mot `RecipeCanonicalizationResult` (som
 * håndhever merge-terskelen per element). Én kjøring per oppskrift i stedet for én per ingrediens –
 * kandidatlisten sendes én gang og Routine-håndtrykket får én rundtur (ADR 0053).
 *
 * Kjører under run-typen `ingredient_extraction` (kanonisering er en del av ingrediensbyggingen),
 * som enkelt-workflowen `canonicalizeIngredient`.
 */

export interface CanonicalizeRecipeIngredientsInput {
  /** Alle distinkte ingrediensreferanser i oppskriften. */
  references: RecipeCanonicalizationReference[];
  /** Eksisterende kanoniske ingredienser å vurdere match mot. */
  candidates: CanonicalIngredientCandidate[];
  /** Laveste mergeConfidence som tillater automatisk match. Standard `MIN_MERGE_CONFIDENCE`. */
  minMergeConfidence?: number;
}

export interface CanonicalizeRecipeIngredientsOptions {
  confidence?: number;
  sourceIds?: string[];
  now?: () => Date;
  createId?: () => string;
}

/** Splitter en "key@version"-streng (PROMPT_VERSIONS) til en PromptVersionRef. */
function promptVersionRef(value: string): { promptKey: string; version: string } {
  const at = value.lastIndexOf("@");
  return at === -1
    ? { promptKey: value, version: "0.0.0" }
    : { promptKey: value.slice(0, at), version: value.slice(at + 1) };
}

/**
 * Kanoniserer oppskriftens ingrediensreferanser via en injisert `ModelClient`.
 * Returnerer en `ProvenanceRun` og – ved suksess – batch-avgjørelsene.
 */
export function canonicalizeRecipeIngredients(
  input: CanonicalizeRecipeIngredientsInput,
  client: ModelClient,
  options: CanonicalizeRecipeIngredientsOptions = {},
): Promise<RunAgentResult<RecipeCanonicalizationResult>> {
  const promptVersion = promptVersionRef(PROMPT_VERSIONS.recipeCanonicalization);
  const minMergeConfidence = input.minMergeConfidence ?? MIN_MERGE_CONFIDENCE;
  return runAgent({
    runType: "ingredient_extraction",
    stepType: "validation",
    promptVersion,
    prompt: recipeCanonicalizationPrompt({
      references: input.references,
      candidates: input.candidates,
      minMergeConfidence,
    }),
    schema: recipeCanonicalizationResultSchema(minMergeConfidence),
    schemaName: "RecipeCanonicalizationResult",
    schemaVersion: promptVersion.version,
    client,
    confidence: options.confidence,
    sourceIds: options.sourceIds,
    now: options.now,
    createId: options.createId,
  });
}

export const canonicalizeRecipeIngredientsWorkflow: PlannedWorkflow = {
  name: "canonicalize-recipe-ingredients",
  description:
    "Kanoniserer alle ingrediensreferansene i én oppskrift i én kjøring: match mot eksisterende " +
    "kanoniske ingredienser, forslag om nye, eller review – med terskel mot aggressiv merge.",
  run: async () => {
    throw new Error(
      "Inngest-trigger ikke koblet på. Kall canonicalizeRecipeIngredients(input, client) direkte " +
        "med en ModelClient. Se ADR 0030/0056 og TODO.md.",
    );
  },
};
