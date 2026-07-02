import type { ImageModelClient, ImageModelRequest, ImageModelResponse } from "@etisk-mat/agents";

/**
 * OpenAI-adapter for `ImageModelClient`-porten (ADR 0150).
 *
 * SOVENDE til repo-eier legger `OPENAI_API_KEY` i miljøet – ingen kode kaller denne i drift ennå.
 * Speiler `createAnthropicModelClient` (ADR 0050): tynn adapter uten policy-beslutninger, injiserbar
 * transport i tester (ingen nettverkskall), nøkkel kun fra opsjon/miljø og logges aldri.
 *
 * Bruker Images-API-et (images/generations) med `gpt-image-1`, som leverer base64. Standardformatet
 * vårt (1536×1024, 3:2 liggende) er en av modellens native størrelser, så genererte bilder får
 * identisk format som manuelt opplastede – uten etterbehandling.
 */

/** Standard bildemodell (kan overstyres via `OPENAI_IMAGE_MODEL`). */
export const DEFAULT_OPENAI_IMAGE_MODEL = "gpt-image-1";

/** Størrelsene Images-API-et støtter for gpt-image-1 (bredde×høyde i piksler). */
const SUPPORTED_SIZES = ["1024x1024", "1536x1024", "1024x1536"] as const;

/** Utsnittet av API-et adapteren bruker. Injiserbart i tester (ingen nettverkskall). */
export interface OpenAiImagesTransport {
  generate(params: { model: string; prompt: string; size: string }): Promise<{
    /** Base64-kodet bilde (uten data-URL-prefiks). */
    imageBase64: string;
    /** Modell-id-en som faktisk svarte. */
    model: string;
  }>;
}

export interface OpenAiImageClientOptions {
  /** API-nøkkel. Default: `process.env.OPENAI_API_KEY`. Logges aldri, legges aldri i repoet. */
  apiKey?: string;
  /** Modell-id. Default: `process.env.OPENAI_IMAGE_MODEL`, ellers `gpt-image-1`. */
  model?: string;
  /** Injiserbar transport for tester. Når satt brukes verken API-nøkkel eller nettverk. */
  transport?: OpenAiImagesTransport;
}

function createDefaultTransport(apiKey: string | undefined): OpenAiImagesTransport {
  const resolvedKey = apiKey ?? process.env.OPENAI_API_KEY;
  if (!resolvedKey) {
    throw new Error(
      "OPENAI_API_KEY mangler. Legg nøkkelen i .env lokalt eller som GitHub-secret " +
        "(miljøet «development») – aldri i repoet. Se .env.example og ADR 0150.",
    );
  }
  return {
    async generate(params) {
      const response = await fetch("https://api.openai.com/v1/images/generations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${resolvedKey}`,
        },
        body: JSON.stringify({
          model: params.model,
          prompt: params.prompt,
          size: params.size,
          n: 1,
        }),
      });
      if (!response.ok) {
        // Feilteksten kan inneholde detaljer fra API-et, men aldri nøkkelen.
        const body = await response.text().catch(() => "");
        throw new Error(
          `OpenAI Images-API-et svarte ${response.status}: ${body.slice(0, 300) || response.statusText}`,
        );
      }
      const payload = (await response.json()) as { data?: { b64_json?: string }[] };
      const imageBase64 = payload.data?.[0]?.b64_json;
      if (!imageBase64) {
        throw new Error("OpenAI Images-API-et returnerte ingen bildedata (tomt svar).");
      }
      return { imageBase64, model: params.model };
    },
  };
}

/**
 * Lager en `ImageModelClient` som genererer bilder via OpenAI sitt Images-API.
 * Feil kastes (manglende nøkkel, ustøttet størrelse, transportfeil, tomt svar) – kalleren
 * (workflowen) fanger dem og markerer kjøringen som `failed`.
 */
export function createOpenAiImageClient(options: OpenAiImageClientOptions = {}): ImageModelClient {
  const model = options.model ?? process.env.OPENAI_IMAGE_MODEL ?? DEFAULT_OPENAI_IMAGE_MODEL;
  const transport = options.transport ?? createDefaultTransport(options.apiKey);

  return {
    async generateImage(request: ImageModelRequest): Promise<ImageModelResponse> {
      const size = `${request.width}x${request.height}`;
      if (!SUPPORTED_SIZES.includes(size as (typeof SUPPORTED_SIZES)[number])) {
        throw new Error(
          `Bildestørrelsen ${size} støttes ikke av ${model}. Støttede størrelser: ` +
            `${SUPPORTED_SIZES.join(", ")}. Standardformatet er 1536x1024 (ADR 0150).`,
        );
      }
      const result = await transport.generate({ model, prompt: request.prompt, size });
      if (!result.imageBase64.trim()) {
        throw new Error("Bildemodellen returnerte ingen bildedata (tomt svar).");
      }
      return {
        imageBase64: result.imageBase64,
        // Images-API-et leverer PNG for gpt-image-1 (base64).
        mimeType: "image/png",
        modelRef: { provider: "openai", name: result.model },
      };
    },
  };
}
