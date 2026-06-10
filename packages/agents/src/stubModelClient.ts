import type { ModelClient, ModelRequest, ModelResponse } from "./modelClient";

/**
 * En frakoblet stub-`ModelClient` for tester og lokal utvikling – gjør INGEN nettverkskall.
 *
 * `responder` avgjør hva «modellen» svarer for en gitt forespørsel: enten en ferdig `ModelResponse`,
 * eller bare svartekst (da brukes `defaultModelRef`). Kast gjerne i `responder` for å simulere en
 * transportfeil – `runAgent` fanger det og markerer kjøringen som `failed`.
 */
export function createStubModelClient(
  responder: (request: ModelRequest) => string | ModelResponse,
  defaultModelRef: ModelResponse["modelRef"] = { provider: "stub", name: "stub-model" },
): ModelClient {
  return {
    generate(request: ModelRequest): Promise<ModelResponse> {
      const result = responder(request);
      const response: ModelResponse =
        typeof result === "string" ? { text: result, modelRef: defaultModelRef } : result;
      return Promise.resolve(response);
    },
  };
}
