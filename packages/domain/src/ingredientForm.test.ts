import { describe, expect, it } from "vitest";
import { ingredientIdForCondition, ingredientNameInForm } from "./ingredientForm";

const INGREDIENTS = [
  { id: "ing-basilikum", canonicalName: "Basilikum" },
  { id: "ing-torket-basilikum", canonicalName: "Tørket basilikum" },
  { id: "ing-oregano", canonicalName: "Oregano" },
  { id: "ing-mais", canonicalName: "Mais" },
  { id: "ing-hermetisk-mais", canonicalName: "Hermetisk mais" },
  { id: "ing-kikerter", canonicalName: "Kikerter" },
  { id: "ing-hermetiske-kikerter", canonicalName: "Hermetiske kikerter" },
  { id: "ing-svarte-bonner", canonicalName: "Svarte bønner" },
];
const pick = (ingredientId: string, condition?: string) =>
  ingredientIdForCondition({ ingredientId, condition }, INGREDIENTS);

describe("tørket og fersk urt er to ingredienser når begge finnes (#887)", () => {
  it("lar tilstanden på linjen avgjøre", () => {
    expect(pick("ing-basilikum", "tørket")).toBe("ing-torket-basilikum");
    expect(pick("ing-basilikum", "Tørket")).toBe("ing-torket-basilikum");
    expect(pick("ing-torket-basilikum", "fersk")).toBe("ing-basilikum");
    expect(pick("ing-basilikum", "fersk")).toBe("ing-basilikum");
    expect(pick("ing-torket-basilikum", "tørket")).toBe("ing-torket-basilikum");
  });

  it("gjetter ikke når tilstanden mangler eller paret ikke finnes", () => {
    expect(pick("ing-basilikum")).toBe("ing-basilikum");
    expect(pick("ing-torket-basilikum")).toBe("ing-torket-basilikum");
    expect(pick("ing-oregano", "tørket")).toBe("ing-oregano");
    expect(pick("ing-ukjent", "tørket")).toBe("ing-ukjent");
  });

  it("lager navnet paret kjennes på", () => {
    expect(ingredientNameInForm("Basilikum", "dried")).toBe("Tørket basilikum");
    expect(ingredientNameInForm("Mais", "canned")).toBe("Hermetisk mais");
    expect(ingredientNameInForm("Kikerter", "canned")).toBe("Hermetiske kikerter");
  });
});

describe("hermetisk vare er en egen ingrediens når begge finnes (#913)", () => {
  it("lar tilstanden på linjen avgjøre", () => {
    for (const condition of ["hermetisert", "hermetisk", "Hermetisk"]) {
      expect(pick("ing-mais", condition)).toBe("ing-hermetisk-mais");
    }
    expect(pick("ing-kikerter", "hermetiserte")).toBe("ing-hermetiske-kikerter");
    expect(pick("ing-hermetisk-mais", "fersk")).toBe("ing-mais");
    expect(pick("ing-hermetisk-mais", "hermetisert")).toBe("ing-hermetisk-mais");
  });

  it("er uendret uten tilstand, i en annen tilstand og uten par", () => {
    expect(pick("ing-mais")).toBe("ing-mais");
    expect(pick("ing-mais", "frossen")).toBe("ing-mais");
    expect(pick("ing-svarte-bonner", "hermetisert")).toBe("ing-svarte-bonner");
    expect(pick("ing-hermetisk-mais", "tørket")).toBe("ing-hermetisk-mais");
  });
});
