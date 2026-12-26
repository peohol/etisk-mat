import { describe, expect, it } from "vitest";
import { RecipeStep } from "@etisk-mat/domain";
import type { RecipeStepContainer } from "@etisk-mat/domain";
import {
  containerLabelsById,
  distinctContainerLabels,
  recipeEquipmentGroups,
  stepEquipmentWithoutContainers,
} from "./step-containers";

function step(partial: {
  order: number;
  kind?: RecipeStep["kind"];
  introducesContainers?: RecipeStepContainer[];
  usesContainerIds?: string[];
}): RecipeStep {
  return RecipeStep.parse({
    id: `s-${partial.order}`,
    order: partial.order,
    kind: partial.kind ?? "prep",
    text: `Steg ${partial.order}`,
    introducesContainers: partial.introducesContainers ?? [],
    usesContainerIds: partial.usesContainerIds ?? [],
  });
}

const steps = [
  step({ order: 0, kind: "prep", introducesContainers: [{ id: "lokbolle", label: "løkbolle" }] }),
  step({
    order: 1,
    kind: "measure",
    introducesContainers: [{ id: "krydder", label: "krydderskål" }],
  }),
  step({ order: 2, kind: "cook", usesContainerIds: ["lokbolle", "krydder"] }),
];

describe("containerLabelsById", () => {
  it("slår opp etikett per innført beholder-id", () => {
    expect(containerLabelsById(steps)).toEqual({ lokbolle: "løkbolle", krydder: "krydderskål" });
  });

  it("beholder FØRSTE etikett ved dobbelt-innføring", () => {
    const dup = [
      step({ order: 0, introducesContainers: [{ id: "b", label: "bolle A" }] }),
      step({ order: 1, introducesContainers: [{ id: "b", label: "bolle B" }] }),
    ];
    expect(containerLabelsById(dup)).toEqual({ b: "bolle A" });
  });
});

describe("distinctContainerLabels", () => {
  it("gir distinkte etiketter i innførings-rekkefølge", () => {
    expect(distinctContainerLabels(steps)).toEqual(["løkbolle", "krydderskål"]);
  });

  it("er tom uten beholdere", () => {
    expect(distinctContainerLabels([step({ order: 0, kind: "cook" })])).toEqual([]);
  });
});

describe("recipeEquipmentGroups", () => {
  it("tar med beholderne fra stegene, uten å gjenta dem som står på lista", () => {
    const groups = recipeEquipmentGroups(["Stekepanne", "Løkbolle"], steps);
    expect(groups.map((g) => [g.category.label, g.items.map((item) => item.name)])).toEqual([
      ["Boller, skåler og fat", ["Løkbolle", "krydderskål"]],
      ["Gryter og panner", ["Stekepanne"]],
    ]);
  });

  it("er tom uten utstyr og beholdere", () => {
    expect(recipeEquipmentGroups([], [step({ order: 0, kind: "cook" })])).toEqual([]);
  });
});

describe("stepEquipmentWithoutContainers", () => {
  it("nevner ikke beholderen to ganger i samme steg", () => {
    const prep = {
      ...step({ order: 0, introducesContainers: [{ id: "lokbolle", label: "løkbolle" }] }),
      equipment: ["Kniv", "Liten bolle til løk"],
    };
    expect(stepEquipmentWithoutContainers(prep, {})).toEqual(["Kniv"]);
    const cook = {
      ...step({ order: 1, usesContainerIds: ["lokbolle"] }),
      equipment: ["Kjele", "Løkbolle"],
    };
    expect(stepEquipmentWithoutContainers(cook, { lokbolle: "løkbolle" })).toEqual(["Kjele"]);
  });
});
