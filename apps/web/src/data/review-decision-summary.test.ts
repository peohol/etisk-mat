import { describe, expect, it } from "vitest";
import type { ReviewIssue } from "@etisk-mat/domain";
import { describeDecisionInput, sortBlockersFirst } from "./review-decision-summary";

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
    expect(
      describeDecisionInput({ action: "borrow_data", freeText: "ing-mvt-lok" }, nameOf),
    ).toEqual(["Lånes fra: Løk"]);
  });

  it("oppsummerer edit_steps med antall steg og ev. utstyrsliste", () => {
    expect(
      describeDecisionInput({
        action: "edit_steps",
        structuredPayload: { steps: ["Hakk løken.", "Stek."], equipment: ["kjele", "bolle"] },
      }),
    ).toEqual(["Ny fremgangsmåte: 2 steg", "Ny utstyrsliste: kjele, bolle"]);
  });

  it("viser hva som rettes etter kilden, og kildens ord (#881)", () => {
    const lines = describeDecisionInput({
      action: "correct_from_source",
      structuredPayload: {
        note: "",
        displayQuantity: 237,
        displayUnit: "ml",
        steps: ["Kok løken."],
        sourceText: "half and half",
      },
    });
    expect(lines.join("\n")).toContain("237 ml");
    expect(lines).toContain("Notatet på linjen er fjernet");
    expect(lines.at(-1)).toBe("Kilden sier: «half and half»");
  });

  it("dismiss/requeue uten payload gir kun ev. beskjed-linjen", () => {
    expect(describeDecisionInput({ action: "dismiss" })).toEqual([]);
    expect(describeDecisionInput({ action: "requeue", notes: "Prøv tynnere skiver." })).toEqual([
      "Beskjed til neste kjøring: «Prøv tynnere skiver.»",
    ]);
  });
});

describe("sortBlockersFirst", () => {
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
    const sorted = sortBlockersFirst([
      issue("w1", "warning"),
      issue("b1", "blocker"),
      issue("w2", "warning"),
      issue("b2", "blocker"),
    ]);
    expect(sorted.map((item) => item.id)).toEqual(["b1", "b2", "w1", "w2"]);
  });
});
