import {
  welfareSourceSuggestionSchemaFor,
  type WelfareSourceSuggestionResult,
} from "@etisk-mat/domain";
import {
  PROMPT_VERSIONS,
  welfareSourceClassificationPrompt,
  type WelfareSourceClassificationContext,
} from "@etisk-mat/prompts";
import { runAgent, type ModelClient, type RunAgentResult } from "@etisk-mat/agents";
import type { PlannedWorkflow } from "./types";

/**
 * Kildedyr-klassifisering (frakoblet, ADR 0138).
 *
 * Lar en agent klassifisere HVILKET dyr en ingrediens stammer fra (ren tekst-tolkning), slik at
 * pipelinen kan auto-innhente dyrevelferd fra den dyrespesifikke rubrikken i stedet for å punte til
 * admin. Samme frakoblede mønster som de øvrige workflowene (jf. `suggestSubstitutions`): prompten
 * bygges av `@etisk-mat/prompts`, kjøres gjennom `runAgent` med en INJISERT `ModelClient`, og output
 * valideres mot `WelfareSourceSuggestionResult` – bundet til ingrediensen vi spør om, så et forslag på
 * feil ingrediens eller et oppdiktet dyr avvises deterministisk. Gjør ingen nettverkskall selv og
 * lagrer ingenting.
 *
 * VIKTIG (prinsipp 9): agenten velger bare KILDEDYRET (og dermed rubrikken). Velferdstallene er
 * deterministiske og produseres aldri av modellen. Forslaget er en MODELL-VURDERING: kjøringen er
 * `needs_review`/`succeeded`, og auto-innhentings-/review-laget gjør et entydig forslag om til en
 * kildebelagt `IngredientWelfareSource` (`buildWelfareSourceFromSuggestion`). Et «usikker»-forslag
 * (sourceAnimal = null) auto-innhentes ALDRI – det går til admin-review (missing_welfare, ADR 0135).
 * Kjører under run-typen `welfare_source_classification` med steg-typen `extraction`.
 */

export type SuggestWelfareSourceInput = WelfareSourceClassificationContext;

export interface SuggestWelfareSourceOptions {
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
 * Klassifiserer kildedyret for ÉN ingrediens via en injisert `ModelClient`. Returnerer en
 * `ProvenanceRun` (succeeded/needs_review/failed) og – ved suksess – det validerte resultatet.
 */
export function suggestWelfareSource(
  input: SuggestWelfareSourceInput,
  client: ModelClient,
  options: SuggestWelfareSourceOptions = {},
): Promise<RunAgentResult<WelfareSourceSuggestionResult>> {
  const promptVersion = promptVersionRef(PROMPT_VERSIONS.welfareSourceClassification);
  return runAgent({
    runType: "welfare_source_classification",
    stepType: "extraction",
    promptVersion,
    prompt: welfareSourceClassificationPrompt(input),
    // Bundet til ingrediensen vi spør om: et forslag på feil ingrediens avvises, og et oppdiktet/
    // ikke-rubrikk-dekt dyr avvises av WelfareSourceAnimal-enumet (LLM-output er ikke til å stole på –
    // prinsipp 3/9).
    schema: welfareSourceSuggestionSchemaFor(input.ingredientId),
    schemaName: "WelfareSourceSuggestionResult",
    schemaVersion: promptVersion.version,
    client,
    confidence: options.confidence,
    sourceIds: options.sourceIds,
    now: options.now,
    createId: options.createId,
  });
}

export const suggestWelfareSourceWorkflow: PlannedWorkflow = {
  name: "suggest-welfare-source",
  description:
    "Klassifiserer kildedyret for en ingrediens (tekst-tolkning) så velferd kan auto-innhentes fra " +
    "den dyrespesifikke rubrikken. Validerer mot WelfareSourceSuggestionResult, bundet til ingrediensen.",
  run: async () => {
    throw new Error(
      "Inngest-trigger ikke koblet på. Kjør i drift via Routine-håndtrykket (ADR 0140): " +
        "«pnpm agent welfare-source start --ingredient <id>» → svar → «… submit». Eller kall " +
        "suggestWelfareSource(input, client) direkte med en ModelClient (stub i test). Se ADR 0138/0140.",
    );
  },
};
