import {
  enforceSourceAllowlist,
  SourceSearchResult,
  type SourceAllowlistEntry,
  type SourceAllowlistVerdict,
} from "@etisk-mat/domain";
import { PROMPT_VERSIONS, sourceSearchPrompt } from "@etisk-mat/prompts";
import { runAgent, type ModelClient, type RunAgentResult } from "@etisk-mat/agents";
import type { PlannedWorkflow } from "./types";

/**
 * Kildesøk-workflow (frakoblet, ADR 0030).
 *
 * Kildesøk-agenten foreslår kandidatkilder for et søk, og en DETERMINISTISK allowlist-sjekk avgjør
 * hva som faktisk slipper gjennom – agenten kan ikke selv utvide allowlisten. Samme frakoblede mønster
 * som de øvrige workflowene: bygg-prompten lages av `@etisk-mat/prompts`, kjøres gjennom `runAgent`
 * (`@etisk-mat/agents`) med en INJISERT `ModelClient`, og output valideres mot `SourceSearchResult`.
 * Gjør ingen nettverkskall selv, crawler ingenting og lagrer ingenting. Kjører under run-typen
 * `source_import` med steg-typen `source_review`.
 */

export interface SearchSourcesInput {
  /** Hva det søkes etter (f.eks. "norske næringsdata for gulrot"). */
  query: string;
  /** Allowlisten av godkjente domener (med valgfri dimensjonsbegrensning). */
  allowlist: SourceAllowlistEntry[];
}

export interface SearchSourcesOptions {
  /** Kallerbestemt confidence for selve kjøringen. */
  confidence?: number;
  /** Kilde-id-er (SourceMetadata) som inngikk i kjøringen. */
  sourceIds?: string[];
  /** Injiserbar klokke/id-generator for deterministiske tester. */
  now?: () => Date;
  createId?: () => string;
}

/** Resultatet: kjøringen, det validerte søkeresultatet, og den deterministiske allowlist-dommen. */
export type SearchSourcesOutcome = RunAgentResult<SourceSearchResult> & {
  /** Allowlist-dom over agentens kandidater. Udefinert hvis kjøringen ikke ga gyldige data. */
  allowlist?: SourceAllowlistVerdict;
};

/** Splitter en "key@version"-streng (PROMPT_VERSIONS) til en PromptVersionRef. */
function promptVersionRef(value: string): { promptKey: string; version: string } {
  const at = value.lastIndexOf("@");
  return at === -1
    ? { promptKey: value, version: "0.0.0" }
    : { promptKey: value.slice(0, at), version: value.slice(at + 1) };
}

/**
 * Kjører kildesøk via en injisert `ModelClient` og håndhever allowlisten deterministisk.
 * Returnerer kjøringen, det validerte søkeresultatet, og en allowlist-dom (godkjente/avviste kandidater).
 */
export async function searchSources(
  input: SearchSourcesInput,
  client: ModelClient,
  options: SearchSourcesOptions = {},
): Promise<SearchSourcesOutcome> {
  const promptVersion = promptVersionRef(PROMPT_VERSIONS.sourceSearch);
  const result = await runAgent({
    runType: "source_import",
    stepType: "source_review",
    promptVersion,
    prompt: sourceSearchPrompt({
      query: input.query,
      allowedDomains: input.allowlist.map((e) => e.domain),
    }),
    schema: SourceSearchResult,
    schemaName: "SourceSearchResult",
    schemaVersion: promptVersion.version,
    client,
    confidence: options.confidence,
    sourceIds: options.sourceIds,
    now: options.now,
    createId: options.createId,
  });

  if (!result.data) return result;
  return { ...result, allowlist: enforceSourceAllowlist(result.data.candidates, input.allowlist) };
}

export const searchSourcesWorkflow: PlannedWorkflow = {
  name: "search-sources",
  description:
    "Foreslår kandidatkilder for et søk innenfor en eksplisitt allowlist, og håndhever allowlisten " +
    "deterministisk (agenten kan ikke utvide den). Ingen crawling. Validerer mot SourceSearchResult.",
  run: async () => {
    throw new Error(
      "Inngest-trigger ikke koblet på. Kall searchSources(input, client) direkte med en ModelClient " +
        "(stub i test/lokal; ekte leverandør-adapter når modellleverandør er valgt). Se ADR 0030 og TODO.md.",
    );
  },
};
