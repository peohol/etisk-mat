import { describe, expect, it } from "vitest";
import { Ingredient } from "./ingredient";

const TS = "2026-06-28T00:00:00.000Z";

function base(overrides: Record<string, unknown> = {}): unknown {
  return {
    id: "ing-hvitlok",
    canonicalName: "Hvitløk",
    slug: "hvitlok",
    category: "grønnsak",
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  };
}

describe("Ingredient.gramPerCountedUnit (ADR 0123)", () => {
  it("er valgfritt – en ingrediens uten feltet er gyldig", () => {
    const result = Ingredient.safeParse(base());
    expect(result.success).toBe(true);
    expect(result.success && result.data.gramPerCountedUnit).toBeUndefined();
  });

  it("godtar et oppslag delenhet → positiv gram-vekt", () => {
    const result = Ingredient.safeParse(base({ gramPerCountedUnit: { fedd: 3 } }));
    expect(result.success).toBe(true);
    expect(result.success && result.data.gramPerCountedUnit).toEqual({ fedd: 3 });
  });

  it("godtar flere delenheter for samme ingrediens", () => {
    const result = Ingredient.safeParse(base({ gramPerCountedUnit: { skive: 30, båt: 45 } }));
    expect(result.success).toBe(true);
  });

  it("avviser en ikke-positiv vekt", () => {
    expect(Ingredient.safeParse(base({ gramPerCountedUnit: { fedd: 0 } })).success).toBe(false);
    expect(Ingredient.safeParse(base({ gramPerCountedUnit: { fedd: -3 } })).success).toBe(false);
  });
});
