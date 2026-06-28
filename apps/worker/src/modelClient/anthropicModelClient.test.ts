import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import {
  DEFAULT_ANTHROPIC_MODEL,
  createAnthropicModelClient,
  stripJsonCodeFence,
  type AnthropicMessagesTransport,
} from "./anthropicModelClient";
import { standardizeRecipe } from "../workflows";

const PROMPT_VERSION = { promptKey: "test-prompt", version: "0.0.1" };

/** Kjører fn med en midlertidig miljøvariabel-verdi (undefined = fjernet), og gjenoppretter etterpå. */
function withEnv<T>(key: string, value: string | undefined, fn: () => T): T {
  const previous = process.env[key];
  if (value === undefined) {
    delete process.env[key];
  } else {
    process.env[key] = value;
  }
  try {
    return fn();
  } finally {
    if (previous === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = previous;
    }
  }
}

type FakeBlock = { type: "text"; text: string } | { type: "thinking"; thinking: string };

/** Bygger et minimalt Anthropic-svar for testene (kun feltene adapteren leser). */
function fakeMessage(
  content: FakeBlock[],
  overrides: { stop_reason?: string; model?: string } = {},
): Anthropic.Messages.Message {
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: overrides.model ?? "claude-opus-4-8-20260301",
    content,
    stop_reason: overrides.stop_reason ?? "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 1 },
  } as unknown as Anthropic.Messages.Message;
}

/** Transport som returnerer et fast svar og fanger parametrene den ble kalt med. */
function fakeTransport(message: Anthropic.Messages.Message): {
  transport: AnthropicMessagesTransport;
  calls: Anthropic.Messages.MessageCreateParamsNonStreaming[];
} {
  const calls: Anthropic.Messages.MessageCreateParamsNonStreaming[] = [];
  return {
    transport: {
      create(params) {
        calls.push(params);
        return Promise.resolve(message);
      },
    },
    calls,
  };
}

describe("stripJsonCodeFence", () => {
  it("fjerner en omsluttende ```json-fence", () => {
    expect(stripJsonCodeFence('```json\n{"a":1}\n```')).toBe('{"a":1}');
  });

  it("fjerner en omsluttende fence uten språk-tag", () => {
    expect(stripJsonCodeFence('```\n{"a":1}\n```')).toBe('{"a":1}');
  });

  it("lar ren JSON og annen tekst stå urørt (kun trim)", () => {
    expect(stripJsonCodeFence('  {"a":1}\n')).toBe('{"a":1}');
    expect(stripJsonCodeFence("tekst med ```kode``` inni")).toBe("tekst med ```kode``` inni");
  });
});

describe("createAnthropicModelClient (injisert transport, ingen nettverk)", () => {
  it("sender prompt med standardmodell, adaptiv tenking og maks tokens", async () => {
    const { transport, calls } = fakeTransport(fakeMessage([{ type: "text", text: "ok" }]));
    const client = withEnv("ANTHROPIC_MODEL", undefined, () =>
      createAnthropicModelClient({ transport }),
    );

    await client.generate({ prompt: "Hei", promptVersion: PROMPT_VERSION });

    expect(calls).toHaveLength(1);
    expect(calls[0]?.model).toBe(DEFAULT_ANTHROPIC_MODEL);
    expect(calls[0]?.max_tokens).toBe(16_000);
    expect(calls[0]?.thinking).toEqual({ type: "adaptive" });
    expect(calls[0]?.messages).toEqual([{ role: "user", content: "Hei" }]);
  });

  it("ANTHROPIC_MODEL-miljøvariabelen overstyrer standardmodellen", async () => {
    const { transport, calls } = fakeTransport(fakeMessage([{ type: "text", text: "ok" }]));
    const client = withEnv("ANTHROPIC_MODEL", "claude-haiku-4-5", () =>
      createAnthropicModelClient({ transport }),
    );

    await client.generate({ prompt: "Hei", promptVersion: PROMPT_VERSION });
    expect(calls[0]?.model).toBe("claude-haiku-4-5");
  });

  it("samler tekstblokker, ignorerer tenkeblokker og setter modelRef fra svaret", async () => {
    const { transport } = fakeTransport(
      fakeMessage([
        { type: "thinking", thinking: "" },
        { type: "text", text: '{"a":' },
        { type: "text", text: "1}" },
      ]),
    );
    const client = createAnthropicModelClient({ transport });

    const response = await client.generate({ prompt: "p", promptVersion: PROMPT_VERSION });
    expect(response.text).toBe('{"a":1}');
    expect(response.modelRef).toEqual({ provider: "anthropic", name: "claude-opus-4-8-20260301" });
  });

  it("normaliserer svar pakket i en markdown-fence", async () => {
    const { transport } = fakeTransport(
      fakeMessage([{ type: "text", text: '```json\n{"a":1}\n```' }]),
    );
    const client = createAnthropicModelClient({ transport });

    const response = await client.generate({ prompt: "p", promptVersion: PROMPT_VERSION });
    expect(response.text).toBe('{"a":1}');
  });

  it("kaster ved avslag (refusal) så runAgent kan markere kjøringen som failed", async () => {
    const { transport } = fakeTransport(fakeMessage([], { stop_reason: "refusal" }));
    const client = createAnthropicModelClient({ transport });

    await expect(client.generate({ prompt: "p", promptVersion: PROMPT_VERSION })).rejects.toThrow(
      /avslo/,
    );
  });

  it("kaster når svaret er avkuttet (max_tokens)", async () => {
    const { transport } = fakeTransport(
      fakeMessage([{ type: "text", text: "{" }], { stop_reason: "max_tokens" }),
    );
    const client = createAnthropicModelClient({ transport });

    await expect(client.generate({ prompt: "p", promptVersion: PROMPT_VERSION })).rejects.toThrow(
      /avkuttet/,
    );
  });

  it("kaster ved tomt svar", async () => {
    const { transport } = fakeTransport(fakeMessage([{ type: "text", text: "   " }]));
    const client = createAnthropicModelClient({ transport });

    await expect(client.generate({ prompt: "p", promptVersion: PROMPT_VERSION })).rejects.toThrow(
      /ingen tekst/,
    );
  });

  it("kaster en tydelig feil når API-nøkkel mangler og ingen transport er injisert", () => {
    withEnv("ANTHROPIC_API_KEY", undefined, () => {
      expect(() => createAnthropicModelClient()).toThrow(/ANTHROPIC_API_KEY mangler/);
    });
  });
});

describe("standardizeRecipe med Anthropic-adapteren (ende til ende, uten nettverk)", () => {
  const TS = "2026-06-12T00:00:00.000Z";
  const validRecipe = {
    id: "recipe-demo",
    title: "Eggerøre med revet gulrot",
    slug: "eggerore-med-revet-gulrot",
    servings: 1,
    ingredients: [
      {
        ingredientId: "ing-egg",
        displayQuantity: 100,
        displayUnit: "g",
        canonicalQuantity: 100,
        canonicalUnit: "g",
      },
    ],
    steps: ["Visp eggene lett sammen.", "Stek til ønsket konsistens."],
    source: { id: "src-demo", sourceType: "manual_entry", title: "Eksempelkilde", retrievedAt: TS },
    createdAt: TS,
    updatedAt: TS,
  };

  it("fence-pakket gyldig Recipe-JSON → succeeded med anthropic-modelRef i provenance", async () => {
    const { transport } = fakeTransport(
      fakeMessage([{ type: "text", text: `\`\`\`json\n${JSON.stringify(validRecipe)}\n\`\`\`` }]),
    );
    const client = createAnthropicModelClient({ transport });

    const result = await standardizeRecipe(
      { rawRecipeText: "2 egg. Visp og stek.", sourceDescription: "Eksempelkilde." },
      client,
      {
        now: () => new Date(TS),
        createId: (() => {
          let i = 0;
          return () => `id-${(i += 1)}`;
        })(),
      },
    );

    expect(result.run.status).toBe("succeeded");
    expect(result.run.modelRef?.provider).toBe("anthropic");
    expect(result.data?.title).toBe("Eggerøre med revet gulrot");
  });
});
