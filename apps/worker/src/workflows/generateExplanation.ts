import { explanationSchemaFor, type Explanation } from "@etisk-mat/domain";
import { PROMPT_VERSIONS, explanationGenerationPrompt } from "@etisk-mat/prompts";
import { runAgent, type ModelClient, type RunAgentResult } from "@etisk-mat/agents";
import type { PlannedWorkflow } from "./types";

/**
 * Forklarings-workflow (frakoblet, ADR 0030/0031).
 *
 * Genererer de to forklaringene publiserings-gaten krever (kort i klart språk + teknisk) fra et
 * ALLEREDE FORELIGGENDE vurderingsgrunnlag – agenten gjør ingen nye vurderinger. Samme frakoblede
 * mønster som de øvrige workflowene: bygg-prompten lages av `@etisk-mat/prompts`, kjøres gjennom
 * `runAgent` (`@etisk-mat/agents`) med en INJISERT `ModelClient`, og output valideres mot
 * `Explanation`-skjemaet. Gjør ingen nettverkskall selv og lagrer ingenting.
 *
 * Kjører under run-typen `explanation_generation` (ADR 0031) med steg-typen `translation` –
 * forklaringen «oversetter» teknisk grunnlag til klartekst, og en egen steg-type ville krevd
 * nok en CHECK-endring uten å gi mer informasjon enn run-typen allerede gir.
 */

export interface GenerateExplanationInput {
  /** Hva som forklares: en ingrediens eller en oppskrift. */
  subjectType: "ingredient" | "recipe";
  /** Kort beskrivelse av subjektet (navn/tittel og nøkkeldata). */
  subjectDescription: string;
  /** Grunnlaget som skal forklares: delskårer, vekter, kilder, confidence. */
  assessmentSummary: string;
}

export interface GenerateExplanationOptions {
  /** Kallerbestemt confidence for selve kjøringen. */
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
 * Genererer forklaringer (kort + teknisk) via en injisert `ModelClient`.
 * Returnerer en `ProvenanceRun` (succeeded/needs_review/failed) og – ved suksess – den validerte forklaringen.
 */
export function generateExplanation(
  input: GenerateExplanationInput,
  client: ModelClient,
  options: GenerateExplanationOptions = {},
): Promise<RunAgentResult<Explanation>> {
  const promptVersion = promptVersionRef(PROMPT_VERSIONS.explanationGeneration);
  return runAgent({
    runType: "explanation_generation",
    stepType: "translation",
    promptVersion,
    prompt: explanationGenerationPrompt(input),
    // Bundet til bestilt subjekt: et svar med feil subjectType avvises på validering.
    schema: explanationSchemaFor(input.subjectType),
    schemaName: "Explanation",
    schemaVersion: promptVersion.version,
    client,
    confidence: options.confidence,
    sourceIds: options.sourceIds,
    now: options.now,
    createId: options.createId,
  });
}

export const generateExplanationWorkflow: PlannedWorkflow = {
  name: "generate-explanation",
  description:
    "Genererer kort (klart språk) og teknisk forklaring av et foreliggende vurderingsgrunnlag – " +
    "uten nye vurderinger. Publiserings-gaten krever begge. Validerer mot Explanation.",
  run: async () => {
    throw new Error(
      "Inngest-trigger ikke koblet på. Kall generateExplanation(input, client) direkte med en ModelClient " +
        "(stub i test/lokal; ekte leverandør-adapter når modellleverandør er valgt). Se ADR 0030/0031 og TODO.md.",
    );
  },
};
