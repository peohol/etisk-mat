import type { ModelRef, PromptVersionRef } from "@etisk-mat/domain";

/**
 * Modell-agnostisk port for å kjøre en agent-prompt.
 *
 * VIKTIG (v1): dette er KUN et grensesnitt (en «port»). Pakken kobler IKKE til noen modellleverandør
 * og gjør INGEN nettverkskall. En ekte adapter (f.eks. mot Anthropic/OpenAI/Vertex) lages senere i
 * apps/worker når repo-eier har lagt inn API-nøkkel/hemmeligheter og valgt leverandør (se ADR 0030).
 * Til tester og lokal utvikling finnes `createStubModelClient`, som er helt frakoblet.
 */

/** Forespørsel til en modell: en ferdig bygget prompt-tekst + versjonssporing. */
export interface ModelRequest {
  /** Ferdig bygget prompt-tekst (typisk fra `@etisk-mat/prompts`). */
  prompt: string;
  /** Hvilken prompt-versjon teksten kommer fra (for sporing/reproduserbarhet). */
  promptVersion: PromptVersionRef;
}

/** Modellens svar: rå tekst (forventet å være JSON som matcher et domeneskjema). */
export interface ModelResponse {
  /** Rå modell-output. `runAgent` parser dette som JSON og validerer mot et Zod-skjema. */
  text: string;
  /** Valgfri referanse til modellen/prosessen som svarte (metadata for provenance). */
  modelRef?: ModelRef;
}

/** Det eneste agent-laget trenger av en modell: gjør en forespørsel om til et tekstsvar. */
export interface ModelClient {
  generate(request: ModelRequest): Promise<ModelResponse>;
}
