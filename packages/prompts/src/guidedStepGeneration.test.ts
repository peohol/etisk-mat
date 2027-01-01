import { describe, expect, it } from "vitest";
import { guidedStepGenerationPrompt } from "./guidedStepGeneration";
import { FIRST_TIME_QUESTION, HOME_COOK_QUESTION, KITCHEN_WALKTHROUGH } from "./practicalCooking";
import { skepticReviewPrompt } from "./skepticReview";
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
    expect(PROMPT_VERSIONS.guidedStepGeneration).toContain("0.15.0");
    // Ingen absolutte krav om beholdere eller faser.
    expect(prompt).not.toMatch(/\bR\d+:/u);
    expect(prompt).not.toContain("FORBEREDELSER");
    expect(prompt).toContain("Trenger ikke retten klargjøring på forhånd, skal den ikke ha det");
    expect(prompt).toContain(
      "Skal en ingrediens rett i retten etter at den er kuttet, trenger den ingen beholder",
    );
  });

  it("setter ro og oversikt foran færrest steg og minst oppvask (ADR 20261231-h4rj)", () => {
    expect(prompt).toContain("den samlede praktiske og mentale belastningen");
    expect(prompt).toContain("Planlegg hele arbeidsflyten først");
    expect(prompt).toContain("Når en tidskritisk del begynner, skal alt den trenger, være klart");
    expect(prompt).toContain("Det som skal i til ulik tid, holdes atskilt");
    expect(prompt).toContain("Skriv aldri bare «kok risen imens»");
    // Rådene som ga overlessede steg i versjon 0.12.0.
    expect(prompt).not.toContain("sett risen til koking mens sausen putrer");
    expect(prompt).not.toContain("Hakket løk trenger");
  });

  it("måles etter det samme som kontrollen", () => {
    const review = skepticReviewPrompt({
      subjectType: "recipe",
      subjectDescription: "Testgryte",
      evidenceSummary: "Ingen",
    });
    for (const line of [...KITCHEN_WALKTHROUGH, HOME_COOK_QUESTION, FIRST_TIME_QUESTION]) {
      expect(prompt).toContain(line);
      expect(review).toContain(line);
    }
    expect(review).toContain("category 'arbeidsflyt'");
    expect(
      skepticReviewPrompt({
        subjectType: "ingredient",
        subjectDescription: "Løk",
        evidenceSummary: "Ingen",
      }),
    ).not.toContain("Praktisk gjennomgang");
  });

  it("nevner ingen av referanserettene, så de prøver reglene og ikke et særtilfelle", () => {
    expect(prompt).not.toMatch(/aubergine|brokkoli|frikadelle/iu);
  });

  it("viser forrige forsøk og funnene når stegene skrives på nytt, men aldri når teksten er ferdig", () => {
    const revision = {
      previousSteps: ["Stek løken. Kok risen imens."],
      findings: ["Steg 1: Risen starter midt i stekingen."],
    };
    const again = guidedStepGenerationPrompt({ ...ctx, revision });
    expect(again).toContain("1. Stek løken. Kok risen imens.");
    expect(again).toContain("- Steg 1: Risen starter midt i stekingen.");
    expect(prompt).not.toContain("Forrige forsøk");
    expect(guidedStepGenerationPrompt({ ...ctx, revision, isTextFixed: true })).not.toContain(
      "Forrige forsøk",
    );
  });

  it("vil ha teksten om maten, ikke om beholderne og det selvsagte redskapet", () => {
    expect(prompt).toContain("Omtal maten, ikke det den ligger i");
    expect(prompt).toContain("Selvsagt utstyr skrives ikke i `text`");
    expect(prompt).toContain("Kjøkkenvekt hører til bare når noe skal veies");
    expect(prompt).toContain("Vanligvis hører tegnet hjemme i");
  });

  it("spør om rekkefølge og tilsyn også når teksten er ferdig skrevet", () => {
    for (const isTextFixed of [false, true]) {
      const text = guidedStepGenerationPrompt({ ...ctx, isTextFixed });
      for (const field of ["dependsOn", "flow.activeMinutes", "flow.unattended", "flow.flexible"])
        expect(text).toContain(`\`${field}\``);
    }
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
