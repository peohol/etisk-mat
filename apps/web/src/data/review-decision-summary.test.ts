import { describe, expect, it } from "vitest";
import type { ReviewIssue } from "@etisk-mat/domain";
import {
  decisionNextStepText,
  decisionUpdatesPreview,
  describeDecisionInput,
  sortIssuesForCards,
} from "./review-decision-summary";

const nameOf = (id: string) => (id === "ing-mvt-lok" ? "Løk" : id);

describe("describeDecisionInput", () => {
  it("oppsummerer set_quantity med mengde, notat og beskjed", () => {
    const lines = describeDecisionInput(
      {
        action: "set_quantity",
        structuredPayload: { displayQuantity: 2, displayUnit: "ss", note: "finhakket" },
        notes: "Bruk helst rapsolje.",
      },
      nameOf,
    );
    expect(lines).toEqual([
      "Ny mengde: 2 ss",
      "Notat på linjen: «finhakket»",
      "Beskjed til neste kjøring: «Bruk helst rapsolje.»",
    ]);
  });

  it("slår opp ingrediensnavn for choose_match og borrow_data", () => {
    expect(
      describeDecisionInput(
        { action: "choose_match", structuredPayload: { matchedIngredientId: "ing-mvt-lok" } },
        nameOf,
      ),
    ).toEqual(["Valgt ingrediens: Løk"]);
    expect(describeDecisionInput({ action: "borrow_data", freeText: "ing-mvt-lok" }, nameOf)).toEqual([
      "Lånes fra: Løk",
    ]);
  });

  it("oppsummerer edit_steps med antall steg og ev. utstyrsliste", () => {
    expect(
      describeDecisionInput({
        action: "edit_steps",
        structuredPayload: { steps: ["Hakk løken.", "Stek."], equipment: ["kjele", "bolle"] },
      }),
    ).toEqual(["Ny fremgangsmåte: 2 steg", "Ny utstyrsliste: kjele, bolle"]);
  });

  it("dismiss/requeue uten payload gir kun ev. beskjed-linjen", () => {
    expect(describeDecisionInput({ action: "dismiss" })).toEqual([]);
    expect(describeDecisionInput({ action: "requeue", notes: "Prøv tynnere skiver." })).toEqual([
      "Beskjed til neste kjøring: «Prøv tynnere skiver.»",
    ]);
  });
});

describe("decisionNextStepText", () => {
  it("requeue-teksten nevner beskjeden kun når den finnes", () => {
    expect(decisionNextStepText({ action: "requeue", notes: "x" })).toContain("beskjeden din");
    expect(decisionNextStepText({ action: "requeue" })).not.toContain("beskjeden din");
  });
  it("dismiss forklarer at ingenting endres", () => {
    expect(decisionNextStepText({ action: "dismiss" })).toContain("uten endring");
  });
});

describe("decisionUpdatesPreview", () => {
  it("recipe-endrende handlinger oppdaterer visningen, dismiss/requeue gjør ikke", () => {
    expect(decisionUpdatesPreview("set_quantity")).toBe(true);
    expect(decisionUpdatesPreview("remove")).toBe(true);
    expect(decisionUpdatesPreview("dismiss")).toBe(false);
    expect(decisionUpdatesPreview("requeue")).toBe(false);
  });
});

describe("sortIssuesForCards", () => {
  it("sorterer blokkere først og bevarer ellers rekkefølgen (stabil)", () => {
    const issue = (id: string, severity: "blocker" | "warning"): ReviewIssue =>
      ({
        id,
        kind: "ill_defined_quantity",
        severity,
        status: "open",
        subjectType: "recipe_line",
        linePosition: 0,
        explanation: "x",
        detectedAt: "2026-07-03T10:00:00.000Z",
      }) as ReviewIssue;
    const sorted = sortIssuesForCards([
      issue("w1", "warning"),
      issue("b1", "blocker"),
      issue("w2", "warning"),
      issue("b2", "blocker"),
    ]);
    expect(sorted.map((item) => item.id)).toEqual(["b1", "b2", "w1", "w2"]);
  });
});
