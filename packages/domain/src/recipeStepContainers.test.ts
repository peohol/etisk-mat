import { describe, expect, it } from "vitest";
import { RecipeStep } from "./recipeStep";
import type { RecipeStepContainer } from "./recipeStep";
import { checkStepContainerConsistency } from "./recipeStepContainers";

/** Bygger et validert steg med valgfrie beholder-felter (resten default). */
function step(partial: {
  order: number;
  kind?: RecipeStep["kind"];
  text?: string;
  introducesContainers?: RecipeStepContainer[];
  usesContainerIds?: string[];
}): RecipeStep {
  return RecipeStep.parse({
    id: `step-${partial.order}`,
    order: partial.order,
    kind: partial.kind ?? "prep",
    text: partial.text ?? `Steg ${partial.order}`,
    introducesContainers: partial.introducesContainers ?? [],
    usesContainerIds: partial.usesContainerIds ?? [],
  });
}

describe("RecipeStep beholder-felter", () => {
  it("defaulter beholder-feltene til tomme lister (bakoverkompatibelt)", () => {
    const parsed = RecipeStep.parse({ id: "s", order: 0, kind: "cook", text: "Stek." });
    expect(parsed.introducesContainers).toEqual([]);
    expect(parsed.usesContainerIds).toEqual([]);
  });
});

describe("checkStepContainerConsistency", () => {
  it("godtar en konsistent innføring → bruk-kobling", () => {
    const steps = [
      step({
        order: 0,
        kind: "prep",
        introducesContainers: [{ id: "lokbolle", label: "løkbolle" }],
      }),
      step({ order: 1, kind: "cook", usesContainerIds: ["lokbolle"] }),
    ];
    expect(checkStepContainerConsistency(steps)).toEqual([]);
  });

  it("ignorerer steg uten beholder-felter", () => {
    const steps = [step({ order: 0, kind: "cook", text: "Kok." })];
    expect(checkStepContainerConsistency(steps)).toEqual([]);
  });

  it("flagger bruk av en beholder som aldri innføres", () => {
    const steps = [step({ order: 0, kind: "cook", usesContainerIds: ["spokelse"] })];
    const problems = checkStepContainerConsistency(steps);
    expect(problems).toEqual([
      { kind: "unknown_container", containerId: "spokelse", stepOrder: 0 },
    ]);
  });

  it("flagger bruk i et TIDLIGERE steg enn innføringen", () => {
    const steps = [
      step({ order: 0, kind: "cook", usesContainerIds: ["lokbolle"] }),
      step({
        order: 1,
        kind: "prep",
        introducesContainers: [{ id: "lokbolle", label: "løkbolle" }],
      }),
    ];
    // Beholderen innføres på order 1 men brukes på order 0 → for tidlig.
    const problems = checkStepContainerConsistency(steps);
    expect(problems).toContainEqual({
      kind: "used_before_introduced",
      containerId: "lokbolle",
      label: "løkbolle",
      stepOrder: 0,
    });
  });

  it("godtar innføring og bruk i SAMME steg (beholderen er klar der og da)", () => {
    const steps = [
      step({
        order: 0,
        kind: "combine",
        introducesContainers: [{ id: "bolle", label: "bolle" }],
        usesContainerIds: ["bolle"],
      }),
    ];
    expect(checkStepContainerConsistency(steps)).toEqual([]);
  });

  it("flagger dobbelt innføring av samme beholder-id", () => {
    const steps = [
      step({
        order: 0,
        kind: "prep",
        introducesContainers: [{ id: "bolle", label: "bolle A" }],
      }),
      step({
        order: 1,
        kind: "prep",
        introducesContainers: [{ id: "bolle", label: "bolle B" }],
      }),
      step({ order: 2, kind: "cook", usesContainerIds: ["bolle"] }),
    ];
    const problems = checkStepContainerConsistency(steps);
    expect(problems).toContainEqual({
      kind: "duplicate_introduction",
      containerId: "bolle",
      label: "bolle A",
      stepOrder: 1,
    });
    // Første innføring vinner som referanse → bruken på order 2 er konsistent (ingen flere funn for den).
    expect(problems.filter((p) => p.kind === "used_before_introduced")).toEqual([]);
    expect(problems.filter((p) => p.kind === "unknown_container")).toEqual([]);
  });

  it("flagger en innført beholder som aldri hentes fra", () => {
    const steps = [
      step({
        order: 0,
        kind: "prep",
        introducesContainers: [{ id: "krydderskal", label: "krydderskål" }],
      }),
      step({ order: 1, kind: "cook", text: "Stek." }),
    ];
    expect(checkStepContainerConsistency(steps)).toEqual([
      {
        kind: "unused_container",
        containerId: "krydderskal",
        label: "krydderskål",
        stepOrder: 0,
      },
    ]);
  });

  it("sorterer funnene på stegrekkefølge", () => {
    const steps = [
      step({ order: 5, kind: "cook", usesContainerIds: ["mangler"] }),
      step({
        order: 1,
        kind: "prep",
        introducesContainers: [{ id: "ubrukt", label: "ubrukt bolle" }],
      }),
    ];
    const problems = checkStepContainerConsistency(steps);
    expect(problems.map((p) => p.stepOrder)).toEqual([1, 5]);
  });
});
