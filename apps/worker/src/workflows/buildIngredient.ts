import { Ingredient } from "@etisk-mat/domain";
import { PROMPT_VERSIONS, ingredientExtractionPrompt } from "@etisk-mat/prompts";
import { runAgent, type ModelClient, type RunAgentResult } from "@etisk-mat/agents";
import type { PlannedWorkflow } from "./types";

/**
 * Build-ingredient-workflow (frakoblet, ADR 0030).
 *
 * Trekker ut og normaliserer én ingrediens fra tekst (typisk en standardisert oppskrift) til en validert
 * `Ingredient`. Samme frakoblede mønster som `standardizeRecipe`: bygg-prompten lages av
 * `@etisk-mat/prompts`, kjøres gjennom `runAgent` (`@etisk-mat/agents`) med en INJISERT `ModelClient`,
 * og output valideres mot `Ingredient`-skjemaet før det pakkes i en `ProvenanceRun`. Gjør ingen
 * nettverkskall selv og lagrer ingenting. Kanonisering/merge mot eksisterende ingredienser og innhenting
 * av `EvidenceItem`-er er egne, senere steg (jf. kanoniserings- og fagagentene).
 */

export interface BuildIngredientInput {
  /** Tekst det skal trekkes ingrediens ut fra (f.eks. en standardisert oppskrift eller ingredienslinje). */
  text: string;
}

export interface BuildIngredientOptions {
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
 * Trekker ut og normaliserer en `Ingredient` via en injisert `ModelClient`.
 * Returnerer en `ProvenanceRun` (succeeded/needs_review/failed) og – ved suksess – den validerte ingrediensen.
 */
export function buildIngredient(
  input: BuildIngredientInput,
  client: ModelClient,
  options: BuildIngredientOptions = {},
): Promise<RunAgentResult<Ingredient>> {
  const promptVersion = promptVersionRef(PROMPT_VERSIONS.ingredientExtraction);
  return runAgent({
    runType: "ingredient_extraction",
    stepType: "extraction",
    promptVersion,
    prompt: ingredientExtractionPrompt(input),
    schema: Ingredient,
    schemaName: "Ingredient",
    schemaVersion: promptVersion.version,
    client,
    confidence: options.confidence,
    sourceIds: options.sourceIds,
    now: options.now,
    createId: options.createId,
  });
}

export const buildIngredientWorkflow: PlannedWorkflow = {
  name: "build-ingredient",
  description:
    "Trekker ut og normaliserer ingredienser, knytter EvidenceItem-er med kilde, og validerer mot Ingredient-skjemaet før lagring.",
  run: async () => {
    throw new Error(
      "Inngest-trigger ikke koblet på. Kall buildIngredient(input, client) direkte med en ModelClient " +
        "(stub i test/lokal; ekte leverandør-adapter når modellleverandør er valgt). Se ADR 0030 og TODO.md.",
    );
  },
};
