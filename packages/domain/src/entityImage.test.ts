import { describe, expect, it } from "vitest";
import { EntityImage, StoredEntityImage } from "./entityImage";

const validManual = {
  entityType: "recipe",
  entityId: "recipe-eggerore",
  storagePath: "recipe/recipe-eggerore/6f1b2c3d.jpg",
  altText: "Eggerøre på en tallerken",
  width: 1536,
  height: 1024,
  source: { kind: "manual_upload", uploadedBy: "admin@example.com" },
};

describe("EntityImage", () => {
  it("godtar et manuelt opplastet bilde", () => {
    const image = EntityImage.parse(validManual);
    expect(image.entityType).toBe("recipe");
    expect(image.source.kind).toBe("manual_upload");
  });

  it("godtar et KI-generert bilde med provenance-kjøring", () => {
    const image = EntityImage.parse({
      ...validManual,
      entityType: "ingredient",
      entityId: "ing-mvt-egg",
      source: { kind: "ai_generated", provenanceRunId: "run-image-1" },
    });
    expect(image.source.kind).toBe("ai_generated");
  });

  it("avviser KI-generert bilde uten provenanceRunId", () => {
    expect(() => EntityImage.parse({ ...validManual, source: { kind: "ai_generated" } })).toThrow();
  });

  it("avviser ukjent entitetstype", () => {
    expect(() => EntityImage.parse({ ...validManual, entityType: "user" })).toThrow();
  });

  it("avviser tom storagePath og ikke-positive dimensjoner", () => {
    expect(() => EntityImage.parse({ ...validManual, storagePath: "" })).toThrow();
    expect(() => EntityImage.parse({ ...validManual, width: 0 })).toThrow();
    expect(() => EntityImage.parse({ ...validManual, height: -1 })).toThrow();
    expect(() => EntityImage.parse({ ...validManual, width: 1.5 })).toThrow();
  });

  it("altText er valgfri", () => {
    const { altText: _altText, ...withoutAlt } = validManual;
    const image = EntityImage.parse(withoutAlt);
    expect(image.altText).toBeUndefined();
  });
});

describe("StoredEntityImage", () => {
  it("krever tidsstempler", () => {
    expect(() => StoredEntityImage.parse(validManual)).toThrow();
    const stored = StoredEntityImage.parse({
      ...validManual,
      createdAt: "2026-07-02T10:00:00Z",
      updatedAt: "2026-07-02T10:00:00Z",
    });
    expect(stored.createdAt).toBe("2026-07-02T10:00:00Z");
  });
});
