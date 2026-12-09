import { describe, expect, it } from "vitest";
import {
  candidateStatusLabel,
  describeClarificationScope,
  INGREDIENT_DECISION_LABEL,
  RECIPE_DECISION_LABEL,
  SUBMISSION_STATUS_LABEL,
} from "./labels";

describe("candidateStatusLabel", () => {
  it("oversetter kjente pipeline-statuser til menneskespråk med passende tone", () => {
    expect(candidateStatusLabel("needs_review")).toEqual({ label: "Til vurdering", tone: "warning" });
    expect(candidateStatusLabel("published")).toEqual({ label: "Publisert", tone: "success" });
    expect(candidateStatusLabel("rejected")).toEqual({ label: "Forkastet", tone: "danger" });
  });

  it("markerer parkert kandidat (blocked_on_ingredients) med advarselstone, ikke nøytralt", () => {
    expect(candidateStatusLabel("blocked_on_ingredients")).toEqual({
      label: "Mangler ingrediensdata",
      tone: "warning",
    });
  });

  it("viser interne arbeidssteg som nøytralt «Under arbeid» – aldri rå status", () => {
    for (const raw of ["extracted", "standardized", "parsed", "deduped", "canonicalized", "evidence_gathered"]) {
      expect(candidateStatusLabel(raw)).toEqual({ label: "Under arbeid", tone: "neutral" });
    }
  });

  it("faller tilbake til «Under arbeid» for ukjent status (ingen rå streng lekker ut)", () => {
    const result = candidateStatusLabel("noe_ukjent");
    expect(result.label).toBe("Under arbeid");
    expect(result.label).not.toContain("_");
  });
});

describe("beslutnings- og innsendings-etiketter", () => {
  it("dekker alle beslutningsverdiene admin kan se", () => {
    expect(RECIPE_DECISION_LABEL.approved).toBe("Godkjent for publisering");
    expect(RECIPE_DECISION_LABEL.rejected).toBe("Forkastet");
    expect(INGREDIENT_DECISION_LABEL.approved_new).toBe("Godkjent som ny");
    expect(INGREDIENT_DECISION_LABEL.matched_existing).toBe("Slått sammen");
    expect(INGREDIENT_DECISION_LABEL.rejected).toBe("Avvist");
    expect(SUBMISSION_STATUS_LABEL.inbox).toBe("I innboks");
    expect(SUBMISSION_STATUS_LABEL.queued).toBe("Sendt til behandling");
  });
});

describe("describeClarificationScope", () => {
  it("beskriver virkeområdet i hverdagsspråk, uten interne koder", () => {
    expect(
      describeClarificationScope(
        {
          ingredients: ["ing-vanilje"],
          categories: ["krydder_urter"],
          dimensions: ["price", "welfare"],
          taskKinds: ["fill_gap"],
        },
        (id) => (id === "ing-vanilje" ? "Vaniljeekstrakt" : id),
      ),
    ).toEqual([
      "Ingredienser: Vaniljeekstrakt",
      "Ingredienskategorier: krydder og urter",
      "Område: pris, dyrevelferd",
      "Arbeid: utfylling av manglende data",
    ]);
  });
});
