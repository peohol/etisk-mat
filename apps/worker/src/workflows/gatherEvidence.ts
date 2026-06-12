import { GatheredEvidence } from "@etisk-mat/domain";
import {
  PROMPT_VERSIONS,
  evidenceGatheringPrompt,
  type EvidenceGatheringContext,
} from "@etisk-mat/prompts";
import { runAgent, type ModelClient, type RunAgentResult } from "@etisk-mat/agents";
import type { PlannedWorkflow } from "./types";

/**
 * Fagagent-workflow (ADR 0052 steg 9, frakoblet som de øvrige).
 *
 * Én kjøring = én dimensjon (ernæring/miljø/dyrevelferd) × én ingrediens. Kalleren
 * (orkestratoren) er ansvarlig for å gi KUN kilder som er godkjent for dimensjonen
 * (`assessEvidenceSourceApproval` håndhever dette deterministisk før publisering), med utdrag
 * fra snapshotene – agenten henter aldri innhold selv. Output er lette, kildebundne påstander
 * (`GatheredEvidence`) som orkestratoren beriker til fulle `EvidenceItem` før lagring.
 */

export type GatherEvidenceInput = EvidenceGatheringContext;

export interface GatherEvidenceOptions {
  /** Kallerbestemt confidence for KJØRINGEN (rubrikk er en åpen beslutning, jf. ADR 0030). */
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
 * Kjører fagagenten via en injisert `ModelClient`.
 * Returnerer en `ProvenanceRun` (succeeded/needs_review/failed) og – ved suksess – påstandene.
 */
export function gatherEvidence(
  input: GatherEvidenceInput,
  client: ModelClient,
  options: GatherEvidenceOptions = {},
): Promise<RunAgentResult<GatheredEvidence>> {
  const promptVersion = promptVersionRef(PROMPT_VERSIONS.evidenceGathering);
  // Låser (samme mønster som extractRecipe/dedupRecipe): dimensjon og subjekt må være nøyaktig
  // input, og hver påstand må peke på en av de faktisk oppgitte kildene – ellers needs_review.
  const knownSourceIds = new Set(input.sources.map((source) => source.sourceRecordId));
  const schema = GatheredEvidence.superRefine((evidence, ctx) => {
    if (evidence.dimension !== input.dimension) {
      ctx.addIssue({
        code: "custom",
        path: ["dimension"],
        message: `dimension må være nøyaktig "${input.dimension}".`,
      });
    }
    if (evidence.subjectType !== "ingredient" || evidence.subjectId !== input.subjectId) {
      ctx.addIssue({
        code: "custom",
        path: ["subjectId"],
        message: `subjectType/subjectId må være ingredient/"${input.subjectId}".`,
      });
    }
    evidence.claims.forEach((claim, index) => {
      if (!knownSourceIds.has(claim.sourceRecordId)) {
        ctx.addIssue({
          code: "custom",
          path: ["claims", index, "sourceRecordId"],
          message: "sourceRecordId må være en av de oppgitte kildene.",
        });
      }
    });
  });
  return runAgent({
    runType: "evidence_review",
    stepType: "extraction",
    promptVersion,
    prompt: evidenceGatheringPrompt(input),
    schema,
    schemaName: "GatheredEvidence",
    schemaVersion: promptVersion.version,
    client,
    confidence: options.confidence,
    sourceIds: options.sourceIds,
    now: options.now,
    createId: options.createId,
  });
}

export const gatherEvidenceWorkflow: PlannedWorkflow = {
  name: "gather-evidence",
  description:
    "Fagagent (ernæring/miljø/dyrevelferd): leser utdrag fra godkjente, dimensjonsavgrensede " +
    "kilder og produserer kildebundne påstander med verdi, enhet, basis og confidence.",
  run: async () => {
    throw new Error(
      "Orkestratoren er ikke koblet på. Kall gatherEvidence(input, client) direkte med en ModelClient. " +
        "Se ADR 0052 og TODO.md.",
    );
  },
};
