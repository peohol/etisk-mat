import { describe, expect, it } from "vitest";
import { guidedStepGenerationPrompt } from "./guidedStepGeneration";
import { PROMPT_VERSIONS } from "./versions";

const ctx = {
  recipeTitle: "Testgryte",
  ingredients: [
    {
      position: 0,
      name: "Løk",
      displayQuantity: 1,
      displayUnit: "stk",
      category: "grønnsak",
      note: "hakket",
    },
    { position: 1, name: "Salt", displayQuantity: 1, displayUnit: "ts", category: "krydder" },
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

  it("koder inn fire-faser-flyten og kategorisert finn frem", () => {
    expect(prompt).toContain("INGREDIENSER");
    expect(prompt).toContain("UTSTYR");
    expect(prompt).toContain("FORBEREDELSER");
    expect(prompt).toContain("TILBEREDING");
    expect(prompt).toContain("mellomlagringsbeholdere");
  });

  it("koder inn beholder-/utstyrsreglene R1–R13 (ADR 0052/0145/0154)", () => {
    expect(PROMPT_VERSIONS.guidedStepGeneration).toContain("0.10.0");
    expect(prompt).toContain("Navnet slutter på det vanlige ordet for tingen");
    for (const rule of [
      "R1:",
      "R2:",
      "R3:",
      "R4:",
      "R5:",
      "R6:",
      "R7:",
      "R8:",
      "R9:",
      "R10:",
      "R11:",
      "R12:",
      "R13:",
    ]) {
      expect(prompt).toContain(rule);
    }
    expect(prompt).toContain("blandes ALDRI i samme beholder");
    expect(prompt).toContain("Tørt og vått aldri i samme beholder");
    expect(prompt).toContain("aldri i samme beholder");
    expect(prompt).toContain("standard kjøkkenutstyr");
  });

  it("skiller implisitt fra ikke-implisitt utstyr i R8 (repo-eier-presisering)", () => {
    // Kun ikke-implisitt utstyr (beholdere/spesialutstyr) skal omtales i trinnene; implisitt
    // standardredskap står kun på lista. Skal ikke motsi R11/R13.
    expect(prompt).toContain("IKKE-IMPLISITT utstyr");
    expect(prompt).toContain("mandolin");
    expect(prompt).toContain("Dette motsier ikke R11/R13.");
  });

  it("koder inn implisitt utstyr (R10, repo-eier-tillegg)", () => {
    expect(prompt).toContain("R10:");
    expect(prompt).toContain("kniv + skjærefjøl");
    expect(prompt).toContain("dørslag");
    expect(prompt).toContain("kokevannet helles av");
    expect(prompt).toContain("kjøkkenvekt");
  });

  it("krever beholderbruk i selve trinnteksten og holder åpenbart redskap utenfor (R11, repo-eier-tillegg)", () => {
    expect(prompt).toContain("R11:");
    // Beholderbruken skal stå EKSPLISITT i selve trinnteksten, med konkret eksempel (løk / hvitløk+ingefær / krydder).
    expect(prompt).toContain("SELVE TRINNTEKSTEN");
    expect(prompt).toContain("Hakk løken og ha den i en bolle");
    expect(prompt).toContain("hvitløk");
    expect(prompt).toContain("ingefær");
    // Åpenbart standardredskap (kniv/stekespade) skrives IKKE inn i teksten, kun på utstyrslisten.
    expect(prompt).toContain("stekespade");
    expect(prompt).toContain("utstyrslisten");
  });

  it("krever maskinlesbar beholder-kobling (R12, ADR 0145): introducesContainers + usesContainerIds", () => {
    expect(prompt).toContain("R12:");
    expect(prompt).toContain("introducesContainers");
    expect(prompt).toContain("usesContainerIds");
    // Stabil id + etikett der beholderen innføres; kun id-en gjenbrukes ved henting.
    expect(prompt).toContain("MASKINLESBART");
    expect(prompt).toContain("NØYAKTIG ÉN gang");
  });

  it("krever konsistente utstyrsnavn og komplett utstyrsliste (R13, ADR 0154)", () => {
    expect(prompt).toContain("R13:");
    expect(prompt).toContain("KONSISTENTE UTSTYRSNAVN");
    // Kokekar/beholdere som brukes i et trinn SKAL stå på utstyrslisten (R8-kompletthet).
    expect(prompt).toContain("SKAL stå på utstyrslisten");
  });

  it("ber agenten referere ingredienslinjer på posisjon, ikke ingrediens-id", () => {
    expect(prompt).toContain("recipeIngredientPosition");
    expect(prompt).toContain("IKKE ingrediens-id");
  });

  it("krever norsk bokmål, confidence og needs_review", () => {
    expect(prompt).toContain("norsk bokmål");
    expect(prompt).toContain("confidence");
    expect(prompt).toContain("needs_review");
  });

  it("tar med oppskriftens ingredienser (med posisjon) og fritekst-steg", () => {
    expect(prompt).toContain("Testgryte");
    expect(prompt).toContain("[0] 1 stk Løk (hakket)");
    expect(prompt).toContain("[1] 1 ts Salt");
    expect(prompt).toContain("Hakk løken.");
    expect(prompt).toContain("Stek i 3 minutter.");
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
