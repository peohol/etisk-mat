import { Recipe, withoutEditorialMarkers } from "@etisk-mat/domain";
import { PROMPT_VERSIONS, recipeStandardizationPrompt } from "@etisk-mat/prompts";
import { runAgent, type ModelClient, type RunAgentResult } from "@etisk-mat/agents";
import type { PlannedWorkflow } from "./types";

/**
 * Standardiserings-workflow (frakoblet, ADR 0030).
 *
 * Komponerer hele agent-pipelinen UTEN å koble til noen modellleverandør: bygg-prompten lages av
 * `@etisk-mat/prompts`, kjøres gjennom `runAgent` (`@etisk-mat/agents`) med en INJISERT `ModelClient`,
 * og output valideres mot `Recipe`-skjemaet før det pakkes i en `ProvenanceRun`. Gjør ingen nettverkskall
 * selv og lagrer ingenting. I test/lokal utvikling injiseres en stub-klient; en ekte leverandør-adapter
 * kobles på senere (krever leverandørvalg + API-nøkkel). Inngest-triggeren er fortsatt ikke koblet på.
 */

export interface StandardizeRecipeInput {
  /** Rå oppskriftstekst fra en GODKJENT kilde. */
  rawRecipeText: string;
  /** Kildebeskrivelse (provenance) som må følge med i utdata. */
  sourceDescription: string;
}

export interface StandardizeRecipeOptions {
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
 * Standardiserer rå oppskriftstekst til en validert `Recipe` via en injisert `ModelClient`.
 * Returnerer en `ProvenanceRun` (succeeded/needs_review/failed) og – ved suksess – den validerte oppskriften.
 */
export async function standardizeRecipe(
  input: StandardizeRecipeInput,
  client: ModelClient,
  options: StandardizeRecipeOptions = {},
): Promise<RunAgentResult<Recipe>> {
  const promptVersion = promptVersionRef(PROMPT_VERSIONS.recipeStandardization);
  const result = await runAgent({
    runType: "recipe_standardization",
    stepType: "extraction",
    promptVersion,
    prompt: recipeStandardizationPrompt(input),
    schema: Recipe,
    schemaName: "Recipe",
    schemaVersion: promptVersion.version,
    client,
    confidence: options.confidence,
    sourceIds: options.sourceIds,
    now: options.now,
    createId: options.createId,
  });
  // Modellen kan ikke godta sin egen mengdeløse linje (ADR 0184): markøren settes bare av en
  // kontrollert beslutning, så den fjernes fra modellsvaret, og linjen flagges som før.
  return result.data ? { ...result, data: withoutEditorialMarkers(result.data) } : result;
}

export const standardizeRecipeWorkflow: PlannedWorkflow = {
  name: "standardize-recipe",
  description:
    "Tar imot rå oppskriftstekst fra en GODKJENT kilde, standardiserer til norsk bokmål og kanoniske enheter, validerer mot Recipe-skjemaet, og lagrer kun ved gyldig resultat.",
  run: async () => {
    throw new Error(
      "Inngest-trigger ikke koblet på. Kall standardizeRecipe(input, client) direkte med en ModelClient " +
        "(stub i test/lokal; ekte leverandør-adapter når modellleverandør er valgt). Se ADR 0030 og TODO.md.",
    );
  },
};
