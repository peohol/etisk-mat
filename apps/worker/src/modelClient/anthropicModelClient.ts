import Anthropic from "@anthropic-ai/sdk";
import type { ModelClient, ModelRequest, ModelResponse } from "@etisk-mat/agents";

/**
 * Anthropic-adapter for `ModelClient`-porten (ADR 0050).
 *
 * Dette er den FØRSTE ekte modelleverandør-tilkoblingen i plattformen: en tynn adapter som sender en
 * ferdig bygget prompt (fra `@etisk-mat/prompts`) til Claude-API-et og returnerer rå tekst. All
 * JSON-parsing og skjemavalidering skjer fortsatt i `runAgent` (`@etisk-mat/agents`) – adapteren tar
 * ingen policy-beslutninger om innholdet.
 *
 * Sikkerhet:
 * - API-nøkkelen leses KUN fra opsjon/miljø (`ANTHROPIC_API_KEY`) og logges aldri.
 * - Adapteren bor i `apps/worker` (server-side); `packages/agents` forblir leverandør-frakoblet.
 * - Tester injiserer en `transport` og gjør INGEN nettverkskall.
 */

/** Standardmodell for agent-laget (repo-eier-beslutning, se ADR 0050). */
export const DEFAULT_ANTHROPIC_MODEL = "claude-opus-4-8";

/**
 * Maks output-tokens per kall (inkluderer modellens interne tenking). 16k holder god margin for
 * JSON-outputene våre og er innenfor anbefalt grense for ikke-strømmende kall.
 */
const DEFAULT_MAX_TOKENS = 16_000;

/** Utsnittet av Anthropic-SDK-en adapteren bruker. Injiserbart i tester (ingen nettverkskall). */
export interface AnthropicMessagesTransport {
  create(
    params: Anthropic.Messages.MessageCreateParamsNonStreaming,
  ): Promise<Anthropic.Messages.Message>;
}

export interface AnthropicModelClientOptions {
  /** API-nøkkel. Default: `process.env.ANTHROPIC_API_KEY`. Logges aldri, legges aldri i repoet. */
  apiKey?: string;
  /** Modell-id. Default: `process.env.ANTHROPIC_MODEL`, ellers `claude-opus-4-8`. */
  model?: string;
  /** Maks output-tokens per kall. */
  maxTokens?: number;
  /** Injiserbar transport for tester. Når satt brukes verken API-nøkkel eller nettverk. */
  transport?: AnthropicMessagesTransport;
}

/**
 * Fjerner ÉN omsluttende markdown-kodeblokk (```json … ``` eller ``` … ```) når hele svaret er
 * pakket inn i en. Prompten krever rå JSON, men dette er en ren transport-normalisering som gjør
 * kjøringer robuste uten å endre innholdet. Tekst som ikke er fence-pakket returneres uendret.
 */
export function stripJsonCodeFence(text: string): string {
  const trimmed = text.trim();
  const match = /^```(?:json)?[ \t]*\n([\s\S]*?)\n?```$/.exec(trimmed);
  const inner = match?.[1];
  return inner === undefined ? trimmed : inner.trim();
}

function createDefaultTransport(apiKey: string | undefined): AnthropicMessagesTransport {
  const resolvedKey = apiKey ?? process.env.ANTHROPIC_API_KEY;
  if (!resolvedKey) {
    throw new Error(
      "ANTHROPIC_API_KEY mangler. Legg nøkkelen i .env lokalt eller som GitHub-secret " +
        "(miljøet «development») – aldri i repoet. Se .env.example og ADR 0050.",
    );
  }
  const client = new Anthropic({ apiKey: resolvedKey });
  return { create: (params) => client.messages.create(params) };
}

/**
 * Lager en `ModelClient` som kjører prompter mot Claude-API-et.
 *
 * Feil blir kastet (manglende nøkkel, transportfeil, avslag, avkuttet svar, tomt svar) –
 * `runAgent` fanger dem og markerer kjøringen som `failed` med feilmeldingen som data.
 */
export function createAnthropicModelClient(
  options: AnthropicModelClientOptions = {},
): ModelClient {
  const model = options.model ?? process.env.ANTHROPIC_MODEL ?? DEFAULT_ANTHROPIC_MODEL;
  const maxTokens = options.maxTokens ?? DEFAULT_MAX_TOKENS;
  const transport = options.transport ?? createDefaultTransport(options.apiKey);

  return {
    async generate(request: ModelRequest): Promise<ModelResponse> {
      const response = await transport.create({
        model,
        max_tokens: maxTokens,
        // Adaptiv tenking: modellen avgjør selv når og hvor mye den resonnerer internt.
        thinking: { type: "adaptive" },
        messages: [{ role: "user", content: request.prompt }],
      });

      if (response.stop_reason === "refusal") {
        throw new Error(
          "Modellen avslo forespørselen (stop_reason=refusal). Kjøringen må vurderes manuelt.",
        );
      }
      if (response.stop_reason === "max_tokens") {
        throw new Error(
          `Modellsvaret ble avkuttet ved maks output-tokens (${maxTokens}). ` +
            "Øk maxTokens eller reduser oppgavens omfang.",
        );
      }

      const text = response.content
        .filter((block): block is Anthropic.Messages.TextBlock => block.type === "text")
        .map((block) => block.text)
        .join("");
      if (!text.trim()) {
        throw new Error("Modellen returnerte ingen tekst (tomt svar).");
      }

      return {
        text: stripJsonCodeFence(text),
        // response.model er den faktiske modell-id-en som svarte (kan avvike fra alias).
        modelRef: { provider: "anthropic", name: response.model },
      };
    },
  };
}
