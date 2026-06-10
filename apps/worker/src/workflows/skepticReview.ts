import { SkepticReview } from "@etisk-mat/domain";
import { PROMPT_VERSIONS, skepticReviewPrompt } from "@etisk-mat/prompts";
import { runAgent, type ModelClient, type RunAgentResult } from "@etisk-mat/agents";
import type { PlannedWorkflow } from "./types";

/**
 * Skeptiker-workflow (frakoblet, ADR 0030).
 *
 * En bevisst motpart som angriper den samlede evidenspakken for én ingrediens eller oppskrift FØR
 * publisering. Samme frakoblede mønster som de øvrige workflowene: bygg-prompten lages av
 * `@etisk-mat/prompts`, kjøres gjennom `runAgent` (`@etisk-mat/agents`) med en INJISERT `ModelClient`,
 * og output valideres mot `SkepticReview`-skjemaet (som håndhever at publiseringsblokkere gir status
 * 'fail'). Gjør ingen nettverkskall selv og lagrer ingenting. Kjører under run-typen `evidence_review`
 * med steg-typen `critique`.
 */

export interface SkepticReviewInput {
  /** Hva som vurderes: en ingrediens eller en oppskrift. */
  subjectType: "ingredient" | "recipe";
  /** Kort beskrivelse av subjektet (navn/tittel og nøkkeldata). */
  subjectDescription: string;
  /** Oppsummering av evidenspakken (kilder, vurderinger, confidence, enheter, skårer). */
  evidenceSummary: string;
}

export interface SkepticReviewOptions {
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
 * Kjører en skeptisk gjennomgang via en injisert `ModelClient`.
 * Returnerer en `ProvenanceRun` (succeeded/needs_review/failed) og – ved gyldig svar – selve `SkepticReview`.
 */
export function runSkepticReview(
  input: SkepticReviewInput,
  client: ModelClient,
  options: SkepticReviewOptions = {},
): Promise<RunAgentResult<SkepticReview>> {
  const promptVersion = promptVersionRef(PROMPT_VERSIONS.skepticReview);
  return runAgent({
    runType: "evidence_review",
    stepType: "critique",
    promptVersion,
    prompt: skepticReviewPrompt(input),
    schema: SkepticReview,
    schemaName: "SkepticReview",
    schemaVersion: promptVersion.version,
    client,
    confidence: options.confidence,
    sourceIds: options.sourceIds,
    now: options.now,
    createId: options.createId,
  });
}

export const skepticReviewWorkflow: PlannedWorkflow = {
  name: "skeptic-review",
  description:
    "Angriper den samlede evidenspakken for en ingrediens/oppskrift før publisering: leter etter " +
    "kilde-, oversettelses-, enhets- og overtolkningsfeil, og setter publiseringsblokkere. Validerer mot SkepticReview.",
  run: async () => {
    throw new Error(
      "Inngest-trigger ikke koblet på. Kall runSkepticReview(input, client) direkte med en ModelClient " +
        "(stub i test/lokal; ekte leverandør-adapter når modellleverandør er valgt). Se ADR 0030 og TODO.md.",
    );
  },
};
