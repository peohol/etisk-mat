import { describe, expect, it } from "vitest";
import { imageGenerationPrompt } from "./imageGeneration";
import { PROMPT_VERSIONS } from "./versions";

describe("imageGenerationPrompt", () => {
  it("bygger en oppskrifts-prompt med versjon, motiv og stilregler", () => {
    const prompt = imageGenerationPrompt({
      entityType: "recipe",
      name: "Eggerøre",
      description: "Kremet eggerøre med gressløk.",
    });
    expect(prompt).toContain(PROMPT_VERSIONS.imageGeneration);
    expect(prompt).toContain("«Eggerøre»");
    expect(prompt).toContain("ferdige retten");
    expect(prompt).toContain("Kremet eggerøre med gressløk.");
    expect(prompt).toContain("3:2");
    expect(prompt).toContain("Ingen tekst");
  });

  it("skiller råvare-motivet fra rett-motivet", () => {
    const prompt = imageGenerationPrompt({ entityType: "ingredient", name: "Gulrot" });
    expect(prompt).toContain("Råvaren «Gulrot»");
    expect(prompt).not.toContain("ferdige retten");
    expect(prompt).not.toContain("Kontekst:");
  });
});
