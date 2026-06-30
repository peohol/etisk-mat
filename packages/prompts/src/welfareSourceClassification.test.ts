import { describe, expect, it } from "vitest";
import {
  WELFARE_SOURCE_ANIMAL_OPTIONS,
  welfareSourceClassificationPrompt,
} from "./welfareSourceClassification";
import { PROMPT_VERSIONS } from "./versions";

const ctx = {
  ingredientId: "ing-mvt-geitost",
  name: "Geitost",
  category: "meieri",
  description: "Brunost laget av geitemelk.",
};

describe("welfareSourceClassificationPrompt", () => {
  const prompt = welfareSourceClassificationPrompt(ctx);

  it("inkluderer versjon og WelfareSourceSuggestionResult-utdataform", () => {
    expect(prompt).toContain(PROMPT_VERSIONS.welfareSourceClassification);
    expect(prompt).toContain("WelfareSourceSuggestionResult");
    expect(prompt).toContain('"suggestion"');
    expect(prompt).toContain('"status"');
  });

  it("holder LLM til tekst-tolkning og forbyr velferdstall (prinsipp 9)", () => {
    expect(prompt).toContain("tekst-tolkning");
    expect(prompt).toContain("IKKE produser");
    expect(prompt).toContain("velferdstall");
  });

  it("ber agenten svare «usikker» (null) ved tvil i stedet for å gjette feil dyr", () => {
    expect(prompt).toContain("null");
    expect(prompt).toContain("usikker");
    expect(prompt).toContain("Ikke dikt opp dyr");
  });

  it("lister hele kildedyr-vokabularet", () => {
    for (const option of WELFARE_SOURCE_ANIMAL_OPTIONS) {
      expect(prompt).toContain(option.value);
    }
  });

  it("tar med ingrediensens id/navn/kategori/beskrivelse", () => {
    expect(prompt).toContain("ing-mvt-geitost");
    expect(prompt).toContain("Geitost");
    expect(prompt).toContain("meieri");
    expect(prompt).toContain("geitemelk");
  });

  it("krever norsk bokmål, confidence og needs_review", () => {
    expect(prompt).toContain("norsk bokmål");
    expect(prompt).toContain("confidence");
    expect(prompt).toContain("needs_review");
  });
});
