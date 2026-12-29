import { describe, expect, it } from "vitest";
import { guidedStepGenerationPrompt, HOME_COOK_QUESTION } from "./guidedStepGeneration";
import { PROMPT_VERSIONS } from "./versions";

const ctx = {
  recipeTitle: "Testgryte",
  ingredients: [
    { position: 0, name: "løk", amount: "1 stk", details: "hakket" },
    { position: 1, name: "rikelig med smør til steking" },
    { position: 2, name: "hvitløk", optional: true },
  ],
  freeformSteps: ["Hakk løken.", "Stek i 3 minutter."],
};

describe("guidedStepGenerationPrompt", () => {
  const prompt = guidedStepGenerationPrompt(ctx);

  it("inkluderer versjon og en eksplisitt konvolutt-utdata med steps/confidence/status", () => {
    expect(prompt).toContain(PROMPT_VERSIONS.guidedStepGeneration);
    expect(prompt).toContain("RecipeStep");
    expect(prompt).toContain("JSON");
    expect(prompt).toContain('"steps"');
    expect(prompt).toContain('"confidence"');
    expect(prompt).toContain('"status"');
    // confidence/status skal høre til konvolutten, ikke det enkelte steget.
    expect(prompt).toContain("KONVOLUTTEN");
  });

  it("sier fra om ingredienser som er tatt ut, bare når det finnes noen", () => {
    expect(prompt).not.toContain("Tatt ut av oppskriften");
    expect(guidedStepGenerationPrompt({ ...ctx, removedIngredients: ["Oliven"] })).toContain(
      "Tatt ut av oppskriften: Oliven.",
    );
  });

  it("lar retten avgjøre hvor mye som klargjøres på forhånd", () => {
    expect(PROMPT_VERSIONS.guidedStepGeneration).toContain("0.12.0");
    // Ingen absolutte krav om beholdere eller faser.
    expect(prompt).not.toMatch(/\bR\d+:/u);
    expect(prompt).not.toContain("FORBEREDELSER");
    expect(prompt).toContain("rett fra pakken, målebegeret eller skjærefjølen og i retten");
    expect(prompt).toContain("Klargjør på forhånd når det har en hensikt");
    expect(prompt).toContain("wok, frityrsteking");
    expect(prompt).toContain("ikke færrest mulig boller");
  });

  it("vil ha teksten om maten, ikke om beholderne og det selvsagte redskapet", () => {
    expect(prompt).toContain("Omtal maten, ikke det den ligger i");
    expect(prompt).toContain("Selvsagt utstyr skrives ikke i `text`");
    expect(prompt).toContain("Kjøkkenvekt hører til bare når noe skal veies");
    expect(prompt).toContain("Vanligvis hører tegnet hjemme i");
  });

  it("spør til slutt om en hjemmekokk ville gjort det slik", () => {
    expect(prompt).toContain(HOME_COOK_QUESTION);
  });

  it("ber agenten referere ingredienslinjer på posisjon, ikke ingrediens-id", () => {
    expect(prompt).toContain("recipeIngredientPosition");
    expect(prompt).toContain("ikke ingrediens-id");
  });

  it("krever norsk bokmål, confidence og needs_review", () => {
    expect(prompt).toContain("norsk bokmål");
    expect(prompt).toContain("confidence");
    expect(prompt).toContain("needs_review");
  });

  it("tar med oppskriftens ingredienser (med posisjon) og fritekst-steg", () => {
    expect(prompt).toContain("Testgryte");
    expect(prompt).toContain("[0] 1 stk løk (hakket)");
    expect(prompt).toContain("[1] rikelig med smør til steking\n");
    expect(prompt).toContain("[2] hvitløk (valgfritt)");
    expect(prompt).toContain("Hakk løken.");
    expect(prompt).toContain("Stek i 3 minutter.");
  });

  it("ber bare om koblinger, utstyr og nedtellinger når teksten er ferdig", () => {
    const fixed = guidedStepGenerationPrompt({ ...ctx, isTextFixed: true });
    expect(fixed).toContain("ordrett");
    expect(fixed).toContain("## Utstyr");
    expect(fixed).not.toContain("## Språk");
    expect(fixed).not.toContain("## Eksempler på nivået");
    expect(fixed).not.toContain(HOME_COOK_QUESTION);
    expect(prompt).toContain(HOME_COOK_QUESTION);
  });

  it("fletter inn beskjeder fra redaksjonen som egen seksjon (ADR 0160), og utelater den ellers", () => {
    const withInstructions = guidedStepGenerationPrompt({
      ...ctx,
      adminInstructions: ["Ubrukt utstyr: «bolle»: Beskriv når bollen brukes i steg 2."],
    });
    expect(withInstructions).toContain("Beskjeder fra redaksjonen (FØLG DISSE)");
    expect(withInstructions).toContain(
      "- Ubrukt utstyr: «bolle»: Beskriv når bollen brukes i steg 2.",
    );
    // Uten beskjeder skal seksjonen ikke finnes i det hele tatt (uendret prompt).
    expect(prompt).not.toContain("Beskjeder fra redaksjonen");
    expect(guidedStepGenerationPrompt({ ...ctx, adminInstructions: [] })).not.toContain(
      "Beskjeder fra redaksjonen",
    );
  });
});
