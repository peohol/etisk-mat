import { describe, expect, it } from "vitest";
import type { PromptVersionRef } from "@etisk-mat/domain";
import {
  createOpenAiImageClient,
  DEFAULT_OPENAI_IMAGE_MODEL,
  type OpenAiImagesTransport,
} from "./openaiImageClient";

const promptVersion: PromptVersionRef = { promptKey: "image-generation", version: "0.1.0" };

function fakeTransport(
  result: { imageBase64: string; model: string } = { imageBase64: "QUJD", model: "gpt-image-1" },
): OpenAiImagesTransport & { calls: { model: string; prompt: string; size: string }[] } {
  const calls: { model: string; prompt: string; size: string }[] = [];
  return {
    calls,
    async generate(params) {
      calls.push(params);
      return result;
    },
  };
}

describe("createOpenAiImageClient", () => {
  it("sender prompt + størrelse til transporten og mapper svaret", async () => {
    const transport = fakeTransport();
    const client = createOpenAiImageClient({ transport });
    const response = await client.generateImage({
      prompt: "Et bilde av eggerøre.",
      promptVersion,
      width: 1536,
      height: 1024,
    });
    expect(transport.calls).toEqual([
      { model: DEFAULT_OPENAI_IMAGE_MODEL, prompt: "Et bilde av eggerøre.", size: "1536x1024" },
    ]);
    expect(response.imageBase64).toBe("QUJD");
    expect(response.mimeType).toBe("image/png");
    expect(response.modelRef).toEqual({ provider: "openai", name: "gpt-image-1" });
  });

  it("avviser en størrelse API-et ikke støtter, med forklaring", async () => {
    const client = createOpenAiImageClient({ transport: fakeTransport() });
    await expect(
      client.generateImage({ prompt: "x", promptVersion, width: 800, height: 600 }),
    ).rejects.toThrow(/800x600.*1536x1024/s);
  });

  it("kaster ved tomt svar", async () => {
    const client = createOpenAiImageClient({
      transport: fakeTransport({ imageBase64: "  ", model: "gpt-image-1" }),
    });
    await expect(
      client.generateImage({ prompt: "x", promptVersion, width: 1536, height: 1024 }),
    ).rejects.toThrow(/ingen bildedata/);
  });

  it("respekterer modell-overstyring via opsjon", async () => {
    const transport = fakeTransport({ imageBase64: "QUJD", model: "gpt-image-2" });
    const client = createOpenAiImageClient({ transport, model: "gpt-image-2" });
    await client.generateImage({ prompt: "x", promptVersion, width: 1024, height: 1024 });
    expect(transport.calls[0]?.model).toBe("gpt-image-2");
  });
});
