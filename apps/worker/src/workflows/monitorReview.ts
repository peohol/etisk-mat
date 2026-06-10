import { monitorReviewSchemaFor, type MonitorReview } from "@etisk-mat/domain";
import { PROMPT_VERSIONS, monitorReviewPrompt } from "@etisk-mat/prompts";
import { runAgent, type ModelClient, type RunAgentResult } from "@etisk-mat/agents";
import type { PlannedWorkflow } from "./types";

/**
 * Monitor-workflow (frakoblet, ADR 0030).
 *
 * Periodisk revisjon av en eksisterende vurdering mot nyere kunnskap (innhentet separat fra
 * godkjente kilder). Guardrail fra agentarkitekturen: monitoren oppdaterer ALDRI skårer direkte –
 * den produserer kun en review-kandidat med diff, som må gjennom den vanlige kjeden (fagvurdering →
 * skeptiker → publiserings-gate) før noe endres. Samme frakoblede mønster som de øvrige workflowene:
 * injisert `ModelClient`, validering mot `MonitorReview` (bundet til bestilt subjekt), ingen
 * nettverkskall, ingenting lagres. Kjører under run-typen `evidence_review` med steg `source_review`.
 */

export interface MonitorReviewInput {
  /** Hva som revideres: en ingrediens eller en oppskrift. */
  subjectType: "ingredient" | "recipe";
  /** Kort beskrivelse av subjektet (navn/tittel og nøkkeldata). */
  subjectDescription: string;
  /** Gjeldende evidenspakke/vurdering (kilder, skårer, confidence, sist vurdert). */
  currentAssessmentSummary: string;
  /** Nyere kunnskap/kandidatfunn fra GODKJENTE kilder. */
  newKnowledgeSummary: string;
}

export interface MonitorReviewOptions {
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
 * Kjører en monitor-revisjon via en injisert `ModelClient`.
 * Returnerer en `ProvenanceRun` (succeeded/needs_review/failed) og – ved gyldig svar – review-kandidaten.
 */
export function runMonitorReview(
  input: MonitorReviewInput,
  client: ModelClient,
  options: MonitorReviewOptions = {},
): Promise<RunAgentResult<MonitorReview>> {
  const promptVersion = promptVersionRef(PROMPT_VERSIONS.monitorReview);
  return runAgent({
    runType: "evidence_review",
    stepType: "source_review",
    promptVersion,
    prompt: monitorReviewPrompt(input),
    // Bundet til bestilt subjekt: et svar med feil subjectType avvises på validering.
    schema: monitorReviewSchemaFor(input.subjectType),
    schemaName: "MonitorReview",
    schemaVersion: promptVersion.version,
    client,
    confidence: options.confidence,
    sourceIds: options.sourceIds,
    now: options.now,
    createId: options.createId,
  });
}

export const monitorReviewWorkflow: PlannedWorkflow = {
  name: "monitor-review",
  description:
    "Reviderer en eksisterende vurdering mot nyere kunnskap fra godkjente kilder og produserer en " +
    "review-kandidat med diff – oppdaterer aldri skårer direkte. Validerer mot MonitorReview.",
  run: async () => {
    throw new Error(
      "Inngest-trigger ikke koblet på. Kall runMonitorReview(input, client) direkte med en ModelClient " +
        "(stub i test/lokal; ekte leverandør-adapter når modellleverandør er valgt). Se ADR 0030 og TODO.md.",
    );
  },
};
