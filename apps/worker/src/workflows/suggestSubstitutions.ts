import {
  substitutionSuggestionSchemaFor,
  type SubstitutionSuggestionResult,
} from "@etisk-mat/domain";
import {
  PROMPT_VERSIONS,
  substitutionSuggestionPrompt,
  type SubstitutionSuggestionContext,
} from "@etisk-mat/prompts";
import { runAgent, type ModelClient, type RunAgentResult } from "@etisk-mat/agents";
import type { PlannedWorkflow } from "./types";

/**
 * Substitusjons-forslag (frakoblet, ADR 0124).
 *
 * Lar en agent FORESLÅ linjenivå-substitusjoner for en oppskrift (tekst-tolkning: hvilke
 * ingredienslinjer kan byttes ut, og med hva). Samme frakoblede mønster som de øvrige workflowene:
 * prompten bygges av `@etisk-mat/prompts`, kjøres gjennom `runAgent` (`@etisk-mat/agents`) med en
 * INJISERT `ModelClient`, og output valideres mot `SubstitutionSuggestionResult` – bundet til
 * oppskriftens faktiske ingredienslinjer, så forslag på ugyldige posisjoner eller «erstatt X med X»
 * avvises deterministisk. Gjør ingen nettverkskall selv og lagrer ingenting.
 *
 * Forslaget er en MODELL-VURDERING, ikke kildefakta: kjøringen er `needs_review`/`succeeded`, og en
 * senere slice gjør et godkjent forslag om til en kildebelagt, publisert `IngredientSubstitution`
 * gjennom review. Kjører under run-typen `substitution_suggestion` med steg-typen `extraction`.
 */

export type SuggestSubstitutionsInput = SubstitutionSuggestionContext;

export interface SuggestSubstitutionsOptions {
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
 * Bygger linjenes ingrediens-id-er indeksert på POSISJON (index = recipeIngredientPosition), slik at
 * skjemaet kan avvise «erstatt X med X». Tomme posisjoner (hull) får tom streng, som ingen reell
 * ingrediens-id matcher.
 */
function lineIngredientIdsByPosition(ctx: SubstitutionSuggestionContext): string[] {
  const maxPosition = ctx.ingredients.reduce((max, line) => Math.max(max, line.position), -1);
  const ids = new Array<string>(maxPosition + 1).fill("");
  for (const line of ctx.ingredients) {
    ids[line.position] = line.ingredientId;
  }
  return ids;
}

/**
 * Foreslår substitusjoner via en injisert `ModelClient`. Returnerer en `ProvenanceRun`
 * (succeeded/needs_review/failed) og – ved suksess – det validerte resultatet (forslag).
 */
export function suggestSubstitutions(
  input: SuggestSubstitutionsInput,
  client: ModelClient,
  options: SuggestSubstitutionsOptions = {},
): Promise<RunAgentResult<SubstitutionSuggestionResult>> {
  const promptVersion = promptVersionRef(PROMPT_VERSIONS.substitutionSuggestion);
  return runAgent({
    runType: "substitution_suggestion",
    stepType: "extraction",
    promptVersion,
    prompt: substitutionSuggestionPrompt(input),
    // Bundet til oppskriftens linjer OG korpuset: forslag på ugyldig posisjon, «erstatt X med X»,
    // eller en oppdiktet id utenfor de tilgjengelige erstatningene avvises deterministisk (LLM-output
    // er ikke til å stole på – prinsipp 3/9).
    schema: substitutionSuggestionSchemaFor(
      lineIngredientIdsByPosition(input),
      input.availableIngredients.map((candidate) => candidate.id),
    ),
    schemaName: "SubstitutionSuggestionResult",
    schemaVersion: promptVersion.version,
    client,
    confidence: options.confidence,
    sourceIds: options.sourceIds,
    now: options.now,
    createId: options.createId,
  });
}

export const suggestSubstitutionsWorkflow: PlannedWorkflow = {
  name: "suggest-substitutions",
  description:
    "Foreslår linjenivå-substitusjoner for en oppskrift (tekst-tolkning). Validerer mot " +
    "SubstitutionSuggestionResult, bundet til oppskriftens linjer. Forslaget går gjennom review.",
  run: async () => {
    throw new Error(
      "Inngest-trigger ikke koblet på. Kjør i drift via Routine-håndtrykket (ADR 0140): " +
        "«pnpm agent substitutions start --input <ctx.json> --key <key>» → svar → «… submit». Eller kall " +
        "suggestSubstitutions(input, client) direkte med en ModelClient (stub i test). Se ADR 0124/0140.",
    );
  },
};
