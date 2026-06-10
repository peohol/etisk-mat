import {
  ingredientCanonicalizationSchema,
  MIN_MERGE_CONFIDENCE,
  type IngredientCanonicalization,
} from "@etisk-mat/domain";
import {
  PROMPT_VERSIONS,
  ingredientCanonicalizationPrompt,
  type CanonicalIngredientCandidate,
} from "@etisk-mat/prompts";
import { runAgent, type ModelClient, type RunAgentResult } from "@etisk-mat/agents";
import type { PlannedWorkflow } from "./types";

/**
 * Canonicalize-ingredient-workflow (frakoblet, ADR 0030).
 *
 * Kobler en normalisert ingrediensreferanse til en eksisterende kanonisk ingrediens (`match_existing`),
 * foreslår en ny (`create_new`), eller ber om manuell review (`needs_review`). Samme frakoblede mønster som
 * de øvrige workflowene: bygg-prompten lages av `@etisk-mat/prompts`, kjøres gjennom `runAgent`
 * (`@etisk-mat/agents`) med en INJISERT `ModelClient`, og output valideres mot
 * `IngredientCanonicalization`-skjemaet (som håndhever at det ikke gjøres aggressiv merge under
 * confidence-terskelen). Gjør ingen nettverkskall selv og lagrer ingenting.
 *
 * Kjører under run-typen `ingredient_extraction` (kanonisering er en del av ingrediensbyggingen);
 * en egen run-type ville krevd en persistens-migrasjon og er bevisst utelatt her.
 */

export interface CanonicalizeIngredientInput {
  /** Den normaliserte ingrediensreferansen som skal kanoniseres (f.eks. "vårløk"). */
  ingredientReference: string;
  /** Eksisterende kanoniske ingredienser å vurdere match mot. Tom liste = ingen kandidater. */
  candidates: CanonicalIngredientCandidate[];
  /** Laveste mergeConfidence som tillater automatisk match. Standard `MIN_MERGE_CONFIDENCE`. */
  minMergeConfidence?: number;
}

export interface CanonicalizeIngredientOptions {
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
 * Kanoniserer en ingrediensreferanse via en injisert `ModelClient`.
 * Returnerer en `ProvenanceRun` (succeeded/needs_review/failed) og – ved suksess – kanoniseringsavgjørelsen.
 */
export function canonicalizeIngredient(
  input: CanonicalizeIngredientInput,
  client: ModelClient,
  options: CanonicalizeIngredientOptions = {},
): Promise<RunAgentResult<IngredientCanonicalization>> {
  const promptVersion = promptVersionRef(PROMPT_VERSIONS.ingredientCanonicalization);
  const minMergeConfidence = input.minMergeConfidence ?? MIN_MERGE_CONFIDENCE;
  return runAgent({
    runType: "ingredient_extraction",
    stepType: "validation",
    promptVersion,
    prompt: ingredientCanonicalizationPrompt({
      ingredientReference: input.ingredientReference,
      candidates: input.candidates,
      minMergeConfidence,
    }),
    schema: ingredientCanonicalizationSchema(minMergeConfidence),
    schemaName: "IngredientCanonicalization",
    schemaVersion: promptVersion.version,
    client,
    confidence: options.confidence,
    sourceIds: options.sourceIds,
    now: options.now,
    createId: options.createId,
  });
}

export const canonicalizeIngredientWorkflow: PlannedWorkflow = {
  name: "canonicalize-ingredient",
  description:
    "Knytter en normalisert ingrediensreferanse til en eksisterende kanonisk ingrediens, foreslår en ny, " +
    "eller ber om review – med terskel mot aggressiv merge. Validerer mot IngredientCanonicalization.",
  run: async () => {
    throw new Error(
      "Inngest-trigger ikke koblet på. Kall canonicalizeIngredient(input, client) direkte med en ModelClient " +
        "(stub i test/lokal; ekte leverandør-adapter når modellleverandør er valgt). Se ADR 0030 og TODO.md.",
    );
  },
};
