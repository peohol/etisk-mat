import type { ModelRef, PromptVersionRef } from "@etisk-mat/domain";

/**
 * Modell-agnostisk port for å generere et BILDE fra en prompt (ADR 0150).
 *
 * Parallell til `ModelClient` (tekst → JSON): denne pakken kobler IKKE til noen leverandør og gjør
 * INGEN nettverkskall. Den ekte adapteren er `createOpenAiImageClient` i apps/worker (sovende til
 * repo-eier legger `OPENAI_API_KEY` i miljøet); til tester finnes `createStubImageModelClient`.
 *
 * Prinsipp 9 gjelder ikke her (et bilde er ikke et faktatall), men provenance gjør: hvert generert
 * bilde spores i en `ProvenanceRun` (run-type `image_generation`) og publiseres ALDRI uten
 * admin-godkjenning.
 */

/** Forespørsel om ett generert bilde. */
export interface ImageModelRequest {
  /** Ferdig bygget bildeprompt (typisk fra `@etisk-mat/prompts`). */
  prompt: string;
  /** Hvilken prompt-versjon teksten kommer fra (for sporing/reproduserbarhet). */
  promptVersion: PromptVersionRef;
  /** Ønsket bildestørrelse i piksler. Standardformatet er 1536×1024 (3:2, ADR 0150). */
  width: number;
  height: number;
}

/** Modellens svar: bildedata (base64) + metadata. */
export interface ImageModelResponse {
  /** Selve bildet, base64-kodet (uten data-URL-prefiks). */
  imageBase64: string;
  /** F.eks. "image/png" eller "image/jpeg" – slik leverandøren leverte det. */
  mimeType: string;
  /** Referanse til modellen som genererte (metadata for provenance). */
  modelRef?: ModelRef;
}

/** Det eneste bildelaget trenger av en leverandør: prompt → bilde. */
export interface ImageModelClient {
  generateImage(request: ImageModelRequest): Promise<ImageModelResponse>;
}
