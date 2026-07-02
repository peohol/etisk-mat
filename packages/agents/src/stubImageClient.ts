import type { ImageModelClient, ImageModelRequest, ImageModelResponse } from "./imageClient";

/** En gyldig 1×1 px JPEG (base64) – nok til at tester kan behandle «ekte» bildedata frakoblet. */
export const STUB_IMAGE_BASE64 =
  "/9j/4AAQSkZJRgABAQEAAAAAAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0a" +
  "HBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAA" +
  "AAAAAAAAAAAACv/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==";

/**
 * En frakoblet stub-`ImageModelClient` for tester – gjør INGEN nettverkskall.
 * Uten `responder` returneres en gyldig 1×1 px JPEG. Kast gjerne i `responder` for å simulere
 * transportfeil.
 */
export function createStubImageModelClient(
  responder?: (request: ImageModelRequest) => ImageModelResponse,
): ImageModelClient {
  return {
    generateImage(request: ImageModelRequest): Promise<ImageModelResponse> {
      if (responder) return Promise.resolve(responder(request));
      return Promise.resolve({
        imageBase64: STUB_IMAGE_BASE64,
        mimeType: "image/jpeg",
        modelRef: { provider: "stub", name: "stub-image-model" },
      });
    },
  };
}
