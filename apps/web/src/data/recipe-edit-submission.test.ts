import { describe, expect, it } from "vitest";
import {
  buildRecipeEditSubmissionText,
  hasAgentTrackEdits,
  type AgentTrackEdits,
} from "./recipe-edit-submission";

const emptyEdits: AgentTrackEdits = {
  newIngredients: [],
  addedEquipment: [],
  removedEquipment: [],
  removedStepIngredients: [],
};

describe("hasAgentTrackEdits", () => {
  it("tomt sett har ingen agent-endringer", () => {
    expect(hasAgentTrackEdits(emptyEdits)).toBe(false);
  });

  it("en ny ingrediens teller", () => {
    expect(hasAgentTrackEdits({ ...emptyEdits, newIngredients: [{ name: "karri" }] })).toBe(true);
  });

  it("omskrevne steg teller", () => {
    expect(hasAgentTrackEdits({ ...emptyEdits, rewrittenSteps: ["Kok opp."] })).toBe(true);
  });
});

describe("buildRecipeEditSubmissionText", () => {
  const base = {
    title: "Gulrotsuppe",
    slug: "recipe-gulrotsuppe",
    sourceLabel: "etiskmat.no",
    currentIngredients: ["500 g gulrot", "2 fedd hvitløk"],
    currentEquipment: ["kjele"],
    currentSteps: ["Skrell gulrøttene.", "Kok møre."],
  };

  it("inneholder hele den gjeldende oppskriften + endringsseksjonen", () => {
    const text = buildRecipeEditSubmissionText({
      ...base,
      edits: {
        ...emptyEdits,
        newIngredients: [{ name: "karri", displayQuantity: 1, displayUnit: "ss" }],
        addedEquipment: ["stavmikser"],
      },
    });
    expect(text).toContain("Gulrotsuppe");
    expect(text).toContain("recipe-gulrotsuppe");
    expect(text).toContain("Opprinnelig kilde: etiskmat.no");
    expect(text).toContain("- 500 g gulrot");
    expect(text).toContain("1. Skrell gulrøttene.");
    expect(text).toContain("Legg til ny ingrediens (hentes inn kildebelagt): 1 ss karri.");
    expect(text).toContain("Legg til utstyr: stavmikser.");
  });

  it("ny ingrediens uten mengde rendres kun med navn (+ evt. notat)", () => {
    const text = buildRecipeEditSubmissionText({
      ...base,
      edits: { ...emptyEdits, newIngredients: [{ name: "salt", note: "etter smak" }] },
    });
    expect(text).toContain("Legg til ny ingrediens (hentes inn kildebelagt): salt (etter smak).");
  });

  it("omskrevne steg og fjernet steg-ingrediens kommer med", () => {
    const text = buildRecipeEditSubmissionText({
      ...base,
      edits: {
        ...emptyEdits,
        rewrittenSteps: ["Skrell.", "Kok.", "Kjør glatt."],
        removedStepIngredients: ["fløte"],
      },
    });
    expect(text).toContain("Erstatt fremgangsmåten med:");
    expect(text).toContain("3. Kjør glatt.");
    expect(text).toContain("Fjern ingrediensen «fløte» (brukt i et steg)");
  });

  it("utelater tomme seksjoner (ingen endringer ⇒ ingen «endringer»-blokk)", () => {
    const text = buildRecipeEditSubmissionText({ ...base, edits: emptyEdits });
    expect(text).not.toContain("Endringer admin ber om");
  });
});
