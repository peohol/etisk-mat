import { describe, expect, it } from "vitest";
import { hasOwnerAnswers } from "./own-recipes";

describe("hasOwnerAnswers", () => {
  it("er sann bare for en oppskrift eieren har svart på (#978)", () => {
    expect(hasOwnerAnswers("e3f7502e-7586-44b0-bb6f-fc7d8651c468")).toBe(true);
    expect(hasOwnerAnswers("ukjent")).toBe(false);
  });
});
