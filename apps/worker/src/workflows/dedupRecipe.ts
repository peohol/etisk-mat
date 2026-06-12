import { RecipeDedupDecision } from "@etisk-mat/domain";
import {
  PROMPT_VERSIONS,
  recipeDedupPrompt,
  type RecipeDedupContext,
} from "@etisk-mat/prompts";
import { runAgent, type ModelClient, type RunAgentResult } from "@etisk-mat/agents";
import type { PlannedWorkflow } from "./types";

/**
 * Semantisk dedup-workflow (ADR 0052 steg 7, frakoblet som de øvrige).
 *
 * Vurderer om en kandidat er samme rett som en eksisterende oppskrift, med LAV terskel for å
 * forkaste (repo-eier-policy). Sammenligningskandidatene hentes av kalleren (forfilteret /
 * orkestratoren) via navne-/ingrediensoverlapp. Tar en injisert `ModelClient`; gjør ingen
 * nettverkskall selv og lagrer ingenting.
 */

export type DedupRecipeInput = RecipeDedupContext;

export interface DedupRecipeOptions {
  /** Kallerbestemt confidence (rubrikk er en åpen beslutning, jf. ADR 0030). */
  confidence?: number;
  /** Kilde-id-er (SourceMetadata) som inngikk i kjøringen. */
  sourceIds?: string[];
  /** Injiserbar klokke/id-generator for deterministiske tester. */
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
 * Kjører den semantiske dedup-vurderingen via en injisert `ModelClient`.
 * Returnerer en `ProvenanceRun` (succeeded/needs_review/failed) og – ved suksess – beslutningen.
 */
export function dedupRecipe(
  input: DedupRecipeInput,
  client: ModelClient,
  options: DedupRecipeOptions = {},
): Promise<RunAgentResult<RecipeDedupDecision>> {
  const promptVersion = promptVersionRef(PROMPT_VERSIONS.recipeDedup);
  // Referanse-lås: et duplikat MÅ peke på en av de faktisk oppgitte oppskriftene – en modell
  // som finner på en id ville ellers fått `succeeded` og koblet forkastningen til ingenting.
  const knownIds = new Set(input.existing.map((recipe) => recipe.recipeId));
  const schema = RecipeDedupDecision.refine(
    (decision) =>
      decision.duplicateOfRecipeId === undefined || knownIds.has(decision.duplicateOfRecipeId),
    {
      path: ["duplicateOfRecipeId"],
      message: "duplicateOfRecipeId må være en av de oppgitte sammenligningskandidatene.",
    },
  );
  return runAgent({
    runType: "recipe_import",
    stepType: "validation",
    promptVersion,
    prompt: recipeDedupPrompt(input),
    schema,
    schemaName: "RecipeDedupDecision",
    schemaVersion: promptVersion.version,
    client,
    confidence: options.confidence,
    sourceIds: options.sourceIds,
    now: options.now,
    createId: options.createId,
  });
}

export const dedupRecipeWorkflow: PlannedWorkflow = {
  name: "dedup-recipe",
  description:
    "Vurderer om en oppskriftskandidat er samme rett som en eksisterende oppskrift (lav terskel " +
    "for å forkaste nesten-duplikater) og peker på hvilken oppskrift den er duplikat av.",
  run: async () => {
    throw new Error(
      "Orkestratoren er ikke koblet på. Kall dedupRecipe(input, client) direkte med en ModelClient. " +
        "Se ADR 0052 og TODO.md.",
    );
  },
};
