import { recipeStepGenerationSchemaFor, type RecipeStepGenerationResult } from "@etisk-mat/domain";
import {
  PROMPT_VERSIONS,
  guidedStepGenerationPrompt,
  type GuidedStepGenerationContext,
} from "@etisk-mat/prompts";
import { runAgent, type ModelClient, type RunAgentResult } from "@etisk-mat/agents";
import type { PlannedWorkflow } from "./types";

/**
 * Veiledet steg-generering (frakoblet, ADR 0027/0064).
 *
 * Gjør en oppskrifts fritekst-fremgangsmåte om til STRUKTURERTE `RecipeStep` (ADR 0026) med utstyr og
 * ingrediensreferanser på posisjon (ADR 20261229-st09). «Finn frem»-stegene legger koden til etterpå
 * (`completeGeneratedSteps`). Samme frakoblede mønster som de øvrige workflowene: prompten bygges av
 * `@etisk-mat/prompts`, kjøres gjennom `runAgent` (`@etisk-mat/agents`) med en INJISERT `ModelClient`,
 * og output valideres mot `RecipeStepGenerationResult` – bundet til oppskriftens ingredienslinjer, så
 * posisjonsreferanser utenfor området avvises. Gjør ingen nettverkskall selv og lagrer ingenting.
 *
 * Kjører under run-typen `guided_step_generation` (ADR 0027) med steg-typen `extraction` – steget
 * trekker en strukturert representasjon ut av oppskriftens trinn.
 */

export type GenerateGuidedStepsInput = GuidedStepGenerationContext;

export interface GenerateGuidedStepsOptions {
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
 * Genererer strukturerte, veiledede steg via en injisert `ModelClient`. Returnerer en `ProvenanceRun`
 * (succeeded/needs_review/failed) og – ved suksess – det validerte resultatet (steg + confidence).
 */
export function generateGuidedSteps(
  input: GenerateGuidedStepsInput,
  client: ModelClient,
  options: GenerateGuidedStepsOptions = {},
): Promise<RunAgentResult<RecipeStepGenerationResult>> {
  const promptVersion = promptVersionRef(PROMPT_VERSIONS.guidedStepGeneration);
  return runAgent({
    runType: "guided_step_generation",
    stepType: "extraction",
    promptVersion,
    prompt: guidedStepGenerationPrompt(input),
    // Bundet til oppskriftens ingredienslinjer: et steg som refererer en posisjon utenfor området avvises.
    // Tider og grader skal stå i oppskriften, så en nedtelling aldri viser et anslag (#689). Tekst som omtaler
    // maten som en beholder («løkbollen»), avvises også.
    schema: recipeStepGenerationSchemaFor(
      input.ingredients.length,
      [
        ...input.freeformSteps,
        ...input.ingredients.flatMap((line) => line.details ?? []),
        ...(input.adminInstructions ?? []),
      ],
      input.ingredients.map(({ name }) => name),
      input.isTextFixed ? input.freeformSteps : undefined,
      input.freeformSteps,
    ),
    schemaName: "RecipeStepGenerationResult",
    schemaVersion: promptVersion.version,
    client,
    confidence: options.confidence,
    sourceIds: options.sourceIds,
    now: options.now,
    createId: options.createId,
  });
}

export const generateGuidedStepsWorkflow: PlannedWorkflow = {
  name: "generate-guided-steps",
  description:
    "Gjør en oppskrift om til strukturerte, veiledede steg (RecipeStep[]) med utledet utstyr. " +
    "Validerer mot RecipeStepGenerationResult.",
  run: async () => {
    throw new Error(
      "Inngest-trigger ikke koblet på. Kall generateGuidedSteps(input, client) direkte med en ModelClient " +
        "(stub i test/lokal; ekte leverandør-adapter når modellleverandør er valgt). Se ADR 0027/0064 og TODO.md.",
    );
  },
};
