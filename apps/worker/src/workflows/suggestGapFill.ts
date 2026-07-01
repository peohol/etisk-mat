import {
  gapFillSuggestionSchemaFor,
  type GapFillSuggestionResult,
  type IngredientGapDimension,
} from "@etisk-mat/domain";
import {
  gapFillSourceSelectionPrompt,
  PROMPT_VERSIONS,
  type GapFillSourceSelectionContext,
} from "@etisk-mat/prompts";
import { runAgent, type ModelClient, type RunAgentResult } from "@etisk-mat/agents";
import type { PlannedWorkflow } from "./types";

/**
 * Gap-fill kilde-oppslag (frakoblet, ADR 0147).
 *
 * Lar en agent VELGE oppslagsnøkkelen/kilden som skal fylle et ingrediens-hull fra hint-køen
 * (ingredient_gap_hints, Fase 5 / PR #437). Ren tekst-tolkning: agenten tolker admins hint til hvilken
 * vare / hvilket kildedyr som skal slås opp mot dimensjonens GODKJENTE kilde. Samme frakoblede mønster
 * som de øvrige workflowene (jf. `suggestSubstitutions`/`suggestWelfareSource`): prompten bygges av
 * `@etisk-mat/prompts`, kjøres gjennom `runAgent` med en INJISERT `ModelClient`, og output valideres mot
 * `GapFillSuggestionResult` – bundet til ingrediensen OG dimensjonen vi spurte om, så et forslag for feil
 * hull avvises deterministisk. Gjør ingen nettverkskall selv og lagrer ingenting.
 *
 * VIKTIG (prinsipp 9): agenten velger BARE oppslaget/kilden. Selve tallet hentes deterministisk av kode
 * (den etterfølgende innhentingen) mot en godkjent kilde – aldri av modellen. Agenten crawler heller aldri
 * admins kilde-lenke (ADR 0051). Forslaget er en MODELL-VURDERING: kjøringen er `needs_review`/`succeeded`,
 * og et godkjent forslag blir et kildebelagt `enter_data`-bevis (ADR 0113) gjennom review. Et
 * «usikker»-forslag (lookupKey = null) innhentes ALDRI – hullet forblir til admin. Kjører under run-typen
 * `gap_fill_suggestion` med steg-typen `extraction`.
 */

export type SuggestGapFillInput = GapFillSourceSelectionContext & {
  /** Dimensjonen hullet gjelder, bundet i skjemaet (samme verdi som `context.dimension`). */
  dimension: IngredientGapDimension;
};

export interface SuggestGapFillOptions {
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
 * Velger oppslagsnøkkelen for ETT ingrediens-hull via en injisert `ModelClient`. Returnerer en
 * `ProvenanceRun` (succeeded/needs_review/failed) og – ved suksess – det validerte resultatet.
 */
export function suggestGapFill(
  input: SuggestGapFillInput,
  client: ModelClient,
  options: SuggestGapFillOptions = {},
): Promise<RunAgentResult<GapFillSuggestionResult>> {
  const promptVersion = promptVersionRef(PROMPT_VERSIONS.gapFillSourceSelection);
  return runAgent({
    runType: "gap_fill_suggestion",
    stepType: "extraction",
    promptVersion,
    prompt: gapFillSourceSelectionPrompt(input),
    // Bundet til ingrediensen OG dimensjonen vi spurte om: et forslag for feil hull avvises
    // deterministisk (LLM-output er ikke til å stole på – prinsipp 3/9).
    schema: gapFillSuggestionSchemaFor(input.ingredientId, input.dimension),
    schemaName: "GapFillSuggestionResult",
    schemaVersion: promptVersion.version,
    client,
    confidence: options.confidence,
    sourceIds: options.sourceIds,
    now: options.now,
    createId: options.createId,
  });
}

export const suggestGapFillWorkflow: PlannedWorkflow = {
  name: "suggest-gap-fill",
  description:
    "Velger oppslagsnøkkelen/kilden som skal fylle et ingrediens-hull (tekst-tolkning av admins hint). " +
    "Validerer mot GapFillSuggestionResult, bundet til ingrediensen og dimensjonen. Tallet hentes " +
    "deterministisk etterpå; forslaget går gjennom review.",
  run: async () => {
    throw new Error(
      "Inngest-trigger ikke koblet på. Kjør i drift via Routine-håndtrykket (ADR 0140): " +
        "«pnpm agent gap-fill start --ingredient <id> --dimension <dim>» → svar → «… submit». Eller kall " +
        "suggestGapFill(input, client) direkte med en ModelClient (stub i test). Se ADR 0147.",
    );
  },
};
