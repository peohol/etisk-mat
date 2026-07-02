import { randomUUID } from "node:crypto";
import { ProvenanceRun } from "@etisk-mat/domain";
import {
  imageGenerationPrompt,
  PROMPT_VERSIONS,
  type ImageGenerationContext,
} from "@etisk-mat/prompts";
import { contentHash, type ImageModelClient } from "@etisk-mat/agents";
import type { PlannedWorkflow } from "./types";

/**
 * Bildegenerering (frakoblet, ADR 0150).
 *
 * Genererer ETT bildeforslag for en oppskrift/ingrediens via en INJISERT `ImageModelClient`
 * (OpenAI-adapteren `createOpenAiImageClient` i drift; stub i test). Samme frakoblede mønster som
 * de øvrige workflowene, men output er et BILDE – ikke JSON – så `runAgent` brukes ikke; workflowen
 * bygger `ProvenanceRun`-en selv (run-type `image_generation`).
 *
 * VIKTIG: et generert bilde publiseres ALDRI direkte. Kjøringen er alltid `needs_review` – bildet
 * vises først når admin godkjenner det (godkjenningen laster det opp til Storage og upsert-er
 * `entity_images`-raden med source `ai_generated` + denne kjøringens id). Gjør ingen nettverkskall
 * selv utover den injiserte klienten og lagrer ingenting.
 */

/** Standardstørrelsen for genererte bilder (3:2, ADR 0150) – native for gpt-image-1. */
export const ENTITY_IMAGE_GENERATION_WIDTH = 1536;
export const ENTITY_IMAGE_GENERATION_HEIGHT = 1024;

export type SuggestEntityImageInput = ImageGenerationContext;

export interface SuggestEntityImageOptions {
  /** Injiserbar klokke/id-generator for deterministiske tester. */
  now?: () => Date;
  createId?: () => string;
}

export interface SuggestEntityImageResult {
  /** Sporingen av kjøringen (needs_review ved suksess, failed ved feil). */
  run: ProvenanceRun;
  /** Bildeforslaget (null når kjøringen feilet). */
  image: {
    base64: string;
    mimeType: string;
    width: number;
    height: number;
  } | null;
}

/** Splitter en "key@version"-streng (PROMPT_VERSIONS) til en PromptVersionRef. */
function promptVersionRef(value: string): { promptKey: string; version: string } {
  const at = value.lastIndexOf("@");
  return at === -1
    ? { promptKey: value, version: "0.0.0" }
    : { promptKey: value.slice(0, at), version: value.slice(at + 1) };
}

/**
 * Genererer ett bildeforslag for én entitet. Kaster aldri – transport-/modellfeil gir en
 * `failed`-kjøring med feilmeldingen som data (samme kontrakt som `runAgent`).
 */
export async function suggestEntityImage(
  input: SuggestEntityImageInput,
  client: ImageModelClient,
  options: SuggestEntityImageOptions = {},
): Promise<SuggestEntityImageResult> {
  const now = options.now ?? (() => new Date());
  const createId = options.createId ?? (() => randomUUID());
  const promptVersion = promptVersionRef(PROMPT_VERSIONS.imageGeneration);
  const prompt = imageGenerationPrompt(input);
  const runId = createId();
  const startedAt = now().toISOString();

  try {
    const response = await client.generateImage({
      prompt,
      promptVersion,
      width: ENTITY_IMAGE_GENERATION_WIDTH,
      height: ENTITY_IMAGE_GENERATION_HEIGHT,
    });
    const run = ProvenanceRun.parse({
      id: runId,
      runType: "image_generation",
      // Alltid review: bildet vises aldri uten admin-godkjenning (ADR 0150).
      status: "needs_review",
      createdBy: "agent",
      startedAt,
      completedAt: now().toISOString(),
      promptVersion,
      ...(response.modelRef ? { modelRef: response.modelRef } : {}),
      inputHash: contentHash(prompt),
      outputHash: contentHash(response.imageBase64),
      notes:
        `Bildeforslag for ${input.entityType === "recipe" ? "oppskriften" : "ingrediensen"} ` +
        `«${input.name}» (${ENTITY_IMAGE_GENERATION_WIDTH}×${ENTITY_IMAGE_GENERATION_HEIGHT}). ` +
        "Publiseres kun etter admin-godkjenning.",
    });
    return {
      run,
      image: {
        base64: response.imageBase64,
        mimeType: response.mimeType,
        width: ENTITY_IMAGE_GENERATION_WIDTH,
        height: ENTITY_IMAGE_GENERATION_HEIGHT,
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const run = ProvenanceRun.parse({
      id: runId,
      runType: "image_generation",
      status: "failed",
      createdBy: "agent",
      startedAt,
      completedAt: now().toISOString(),
      promptVersion,
      inputHash: contentHash(prompt),
      errors: [message],
    });
    return { run, image: null };
  }
}

export const suggestEntityImageWorkflow: PlannedWorkflow = {
  name: "suggest-entity-image",
  description:
    "Genererer et bildeforslag for en oppskrift/ingrediens via bildemodell (OpenAI gpt-image-1, " +
    "1536×1024). Alltid needs_review – admin godkjenner før bildet vises (ADR 0150).",
  run: async () => {
    throw new Error(
      "Sovende til repo-eier tar OpenAI Image API i bruk (OPENAI_API_KEY i miljøet, aldri i repoet). " +
        "Kall suggestEntityImage(input, createOpenAiImageClient()) direkte, eller bruk stub i test. " +
        "Se ADR 0150.",
    );
  },
};
