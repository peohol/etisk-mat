import { describe, expect, it } from "vitest";
import { createStubImageModelClient, STUB_IMAGE_BASE64 } from "@etisk-mat/agents";
import {
  ENTITY_IMAGE_GENERATION_HEIGHT,
  ENTITY_IMAGE_GENERATION_WIDTH,
  suggestEntityImage,
} from "./suggestEntityImage";

const options = {
  now: () => new Date("2026-07-02T10:00:00Z"),
  createId: () => "run-image-test",
};

describe("suggestEntityImage", () => {
  it("gir needs_review-kjøring + bildeforslag ved suksess (aldri publisert direkte)", async () => {
    const client = createStubImageModelClient();
    const result = await suggestEntityImage(
      { entityType: "recipe", name: "Eggerøre", description: "Kremet eggerøre." },
      client,
      options,
    );
    expect(result.run.status).toBe("needs_review");
    expect(result.run.runType).toBe("image_generation");
    expect(result.run.id).toBe("run-image-test");
    expect(result.run.promptVersion?.promptKey).toBe("image-generation");
    expect(result.run.outputHash).toBeDefined();
    expect(result.image).toEqual({
      base64: STUB_IMAGE_BASE64,
      mimeType: "image/jpeg",
      width: ENTITY_IMAGE_GENERATION_WIDTH,
      height: ENTITY_IMAGE_GENERATION_HEIGHT,
    });
  });

  it("ber om standardformatet 1536×1024 (3:2)", async () => {
    let requestedSize: string | null = null;
    const client = createStubImageModelClient((request) => {
      requestedSize = `${request.width}x${request.height}`;
      return {
        imageBase64: STUB_IMAGE_BASE64,
        mimeType: "image/png",
        modelRef: { provider: "openai", name: "gpt-image-1" },
      };
    });
    await suggestEntityImage({ entityType: "ingredient", name: "Gulrot" }, client, options);
    expect(requestedSize).toBe("1536x1024");
  });

  it("gir failed-kjøring med feilmelding når modellen feiler – kaster aldri", async () => {
    const client = createStubImageModelClient(() => {
      throw new Error("OPENAI_API_KEY mangler.");
    });
    const result = await suggestEntityImage(
      { entityType: "recipe", name: "Eggerøre" },
      client,
      options,
    );
    expect(result.run.status).toBe("failed");
    expect(result.run.errors).toEqual(["OPENAI_API_KEY mangler."]);
    expect(result.image).toBeNull();
  });
});
