import { describe, expect, it } from "vitest";
import { IngredientGapHint, StoredIngredientGapHint } from "./ingredientGapHint";

const BASE = { ingredientId: "ing-mvt-egg", dimension: "environment" as const };

describe("IngredientGapHint", () => {
  it("godtar en hint med kommentar", () => {
    const parsed = IngredientGapHint.parse({ ...BASE, comment: "Prøv Agri-footprint." });
    expect(parsed.status).toBe("submitted");
    expect(parsed.comment).toBe("Prøv Agri-footprint.");
  });

  it("godtar en hint med kun kilde-lenke", () => {
    const parsed = IngredientGapHint.parse({ ...BASE, sourceUrl: "https://example.com/data" });
    expect(parsed.sourceUrl).toBe("https://example.com/data");
  });

  it("avviser en submitted hint uten kommentar og uten kilde", () => {
    expect(() => IngredientGapHint.parse({ ...BASE })).toThrow();
  });

  it("avviser en ikke-http kilde-lenke", () => {
    expect(() => IngredientGapHint.parse({ ...BASE, sourceUrl: "ftp://x/y" })).toThrow();
  });

  it("godtar en dismissed hint uten innhold", () => {
    const parsed = IngredientGapHint.parse({ ...BASE, status: "dismissed" });
    expect(parsed.status).toBe("dismissed");
  });

  it("avviser ukjent dimensjon", () => {
    expect(() => IngredientGapHint.parse({ ...BASE, dimension: "taste", comment: "x" })).toThrow();
  });
});

describe("StoredIngredientGapHint", () => {
  it("validerer en lagret rad med tidsstempler", () => {
    const parsed = StoredIngredientGapHint.parse({
      ...BASE,
      comment: "Se Animalia.",
      status: "submitted",
      submittedBy: "admin@example.com",
      createdAt: "2026-07-01T10:00:00.000Z",
      updatedAt: "2026-07-01T10:00:00.000Z",
    });
    expect(parsed.submittedBy).toBe("admin@example.com");
  });
});
