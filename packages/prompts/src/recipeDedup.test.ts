import { describe, expect, it } from "vitest";
import { recipeDedupPrompt } from "./recipeDedup";
import { PROMPT_VERSIONS } from "./versions";

describe("recipeDedupPrompt", () => {
  const prompt = recipeDedupPrompt({
    candidateTitle: "Linsegryte med gulrot",
    candidateIngredientNames: ["røde linser", "gulrot"],
    candidateCategory: "gryte",
    existing: [
      {
        recipeId: "recipe-rod-linsegryte",
        title: "Rød linsegryte",
        ingredientNames: ["røde linser", "gulrot", "løk"],
      },
    ],
  });

  it("inkluderer versjon, skjema, kandidat og sammenligningsgrunnlag", () => {
    expect(prompt).toContain(PROMPT_VERSIONS.recipeDedup);
    expect(prompt).toContain("RecipeDedupDecision");
    expect(prompt).toContain("Linsegryte med gulrot");
    expect(prompt).toContain("recipe-rod-linsegryte");
  });

  it("koder inn lav forkastningsterskel og id-bindingen", () => {
    expect(prompt).toContain("LAV TERSKEL FOR Å FORKASTE");
    expect(prompt).toContain("velg duplicate");
    expect(prompt).toContain("MÅ være en av id-ene i listen");
  });

  it("håndterer tomt sammenligningsgrunnlag eksplisitt", () => {
    const empty = recipeDedupPrompt({
      candidateTitle: "Ny rett",
      candidateIngredientNames: ["tofu"],
      existing: [],
    });
    expect(empty).toContain("ingen sammenligningskandidater funnet");
  });
});
