import {
  ExtractedRecipe,
  noRecipeFoundReason,
  textsWithNumbersNotInSource,
  unsupportedServingsReason,
  unsupportedTotalTimeReason,
} from "@etisk-mat/domain";
import { PROMPT_VERSIONS, recipeExtractionPrompt } from "@etisk-mat/prompts";
import { runAgent, type ModelClient, type RunAgentResult } from "@etisk-mat/agents";
import type { PlannedWorkflow } from "./types";

/**
 * Ekstraksjons-workflow (ADR 0052 steg 4, frakoblet som de øvrige).
 *
 * Trekker strukturerte fakta ut av råinnhold fra en GODKJENT kilde (ADR 0051) til et validert
 * `ExtractedRecipe` på kildespråket – uten omskriving. Oversettelse/stil skjer i neste steg
 * (`standardizeRecipe`). Tar en injisert `ModelClient`; gjør ingen nettverkskall selv og lagrer
 * ingenting.
 */

export interface ExtractRecipeInput {
  /** Råinnhold (tekst/HTML) fra snapshotet av en godkjent kilde. */
  rawSourceContent: string;
  /** URL-en innholdet ble hentet fra. */
  sourceUrl: string;
}

export interface ExtractRecipeOptions {
  /** Kallerbestemt confidence (rubrikk er en åpen beslutning, jf. ADR 0030). */
  confidence?: number;
  /** Kilde-id-er (SourceMetadata) som inngikk i kjøringen. */
  sourceIds?: string[];
  /** Injiserbar klokke/id-generator for deterministiske tester. */
  now?: () => Date;
  createId?: () => string;
}

/**
 * Resultatet av ekstraksjonen. I tillegg til den vanlige `RunAgentResult` bærer den `noRecipe` når
 * agenten brukte nødutgangen «ingen komplett oppskrift funnet» (ADR 0134) – da skal kalleren FORKASTE
 * kandidaten rent (ikke stå fast på en valideringsfeil). `noRecipe` settes aldri sammen med `data`.
 */
export interface ExtractRecipeResult extends RunAgentResult<ExtractedRecipe> {
  /** Satt når råkilden ikke er en komplett oppskrift; `message` er agentens begrunnelse. */
  noRecipe?: { message: string };
}

/** Splitter en "key@version"-streng (PROMPT_VERSIONS) til en PromptVersionRef. */
function promptVersionRef(value: string): { promptKey: string; version: string } {
  const at = value.lastIndexOf("@");
  return at === -1
    ? { promptKey: value, version: "0.0.0" }
    : { promptKey: value.slice(0, at), version: value.slice(at + 1) };
}

/**
 * Ekstraherer strukturerte oppskriftsfakta via en injisert `ModelClient`.
 * Returnerer en `ProvenanceRun` (succeeded/needs_review/failed) og – ved suksess – ekstraktet.
 */
export async function extractRecipe(
  input: ExtractRecipeInput,
  client: ModelClient,
  options: ExtractRecipeOptions = {},
): Promise<ExtractRecipeResult> {
  const promptVersion = promptVersionRef(PROMPT_VERSIONS.recipeExtraction);
  // Provenance-lås: ekstraktet MÅ peke på nøyaktig den URL-en vi ga som input. Uten denne ville
  // en modell som bytter til en annen (syntaktisk gyldig) URL stille koble faktaene til feil
  // kilde og likevel få `succeeded`.
  const schema = ExtractedRecipe.refine((data) => data.sourceUrl === input.sourceUrl, {
    path: ["sourceUrl"],
    message: `sourceUrl må være nøyaktig input-URL-en (${input.sourceUrl}).`,
  }).superRefine((data, ctx) => {
    // Alle tall skal være lest av kilden, ikke anslått av modellen (#674, #689).
    const source = input.rawSourceContent;
    const addIssue = (path: string, message: string | null) => {
      if (message !== null) ctx.addIssue({ code: "custom", path: [path], message });
    };
    addIssue("servings", unsupportedServingsReason(data, source));
    addIssue("totalTimeMinutes", unsupportedTotalTimeReason(data, source));
    for (const path of ["ingredientLines", "steps"] as const) {
      for (const text of textsWithNumbersNotInSource(data[path], source)) {
        addIssue(path, `«${text}» har et tall som ikke står i kilden. Behold kildens ordlyd.`);
      }
    }
  });
  // Fang den rå svarteksten (uten å endre den) for å kunne kjenne igjen nødutgangen «ingen komplett
  // oppskrift funnet» (ADR 0134), som ellers bare ser ut som en valideringsfeil for runAgent.
  let rawResponse: string | undefined;
  const capturingClient: ModelClient = {
    generate: async (request) => {
      const response = await client.generate(request);
      rawResponse = response.text;
      return response;
    },
  };
  const result = await runAgent({
    runType: "recipe_import",
    stepType: "extraction",
    promptVersion,
    prompt: recipeExtractionPrompt(input),
    schema,
    schemaName: "ExtractedRecipe",
    schemaVersion: promptVersion.version,
    client: capturingClient,
    confidence: options.confidence,
    sourceIds: options.sourceIds,
    now: options.now,
    createId: options.createId,
  });
  if (!result.data && rawResponse !== undefined) {
    const message = noRecipeFoundReason(rawResponse);
    if (message !== undefined) return { ...result, noRecipe: { message } };
  }
  return result;
}

export const extractRecipeWorkflow: PlannedWorkflow = {
  name: "extract-recipe",
  description:
    "Trekker strukturerte fakta (tittel, ingredienslinjer, trinn, tider, porsjoner) ut av råinnhold " +
    "fra en GODKJENT kilde til et validert ExtractedRecipe på kildespråket – uten prosa/omskriving.",
  run: async () => {
    throw new Error(
      "Orkestratoren er ikke koblet på. Kall extractRecipe(input, client) direkte med en ModelClient. " +
        "Se ADR 0052 og TODO.md.",
    );
  },
};
