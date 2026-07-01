import { describe, expect, it } from "vitest";
import {
  buildRecipeEditSubmissionText,
  hasAgentTrackEdits,
  renderNewIngredientLine,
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

describe("renderNewIngredientLine", () => {
  it("mengde + enhet + navn", () => {
    expect(renderNewIngredientLine({ name: "karri", displayQuantity: 1, displayUnit: "ss" })).toBe(
      "1 ss karri",
    );
  });

  it("uten mengde: kun navn (+ evt. notat)", () => {
    expect(renderNewIngredientLine({ name: "salt", note: "etter smak" })).toBe("salt (etter smak)");
  });
});

describe("buildRecipeEditSubmissionText", () => {
  const base = {
    title: "Gulrotsuppe",
    slug: "recipe-gulrotsuppe",
    sourceLabel: "etiskmat.no",
    ingredients: ["500 g gulrot", "2 fedd hvitløk", "1 ss karri"],
    equipment: ["kjele", "stavmikser"],
    steps: ["Skrell gulrøttene.", "Kok møre.", "Kjør glatt."],
    notes: ["«karri» er ny og finnes ikke i databasen ennå – hentes inn kildebelagt."],
  };

  it("inneholder hele den ønskede oppskriften + merknadene", () => {
    const text = buildRecipeEditSubmissionText(base);
    expect(text).toContain("Gulrotsuppe");
    expect(text).toContain("recipe-gulrotsuppe");
    expect(text).toContain("Opprinnelig kilde: etiskmat.no");
    expect(text).toContain("- 500 g gulrot");
    expect(text).toContain("- 1 ss karri"); // ny ingrediens er ANVENDT i lista, ikke bare beskrevet
    expect(text).toContain("- stavmikser");
    expect(text).toContain("1. Skrell gulrøttene.");
    expect(text).toContain("3. Kjør glatt.");
    expect(text).toContain("Merknader fra admin:");
    expect(text).toContain("«karri» er ny");
  });

  it("utelater tomme seksjoner (ingen merknader ⇒ ingen «merknader»-blokk)", () => {
    const text = buildRecipeEditSubmissionText({ ...base, notes: [] });
    expect(text).not.toContain("Merknader fra admin");
  });
});
