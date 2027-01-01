import { describe, expect, it } from "vitest";
import { RecipeStep } from "./recipeStep";
import {
  preparationSpan,
  presentSteps,
  stepSections,
  withPresentedDetails,
} from "./recipeStepPresentation";
import { isRedundantSensoryCue } from "./sensoryCue";

const steps = (...parts: Partial<RecipeStep>[]): RecipeStep[] =>
  parts.map((part, order) =>
    RecipeStep.parse({ id: `s${order}`, order, kind: "prep", text: "Steg", ...part }),
  );

/** Frikadellene slik de ble skrevet før revisjonen: beholdere, vanlig redskap og gjentatt ferdighetstegn. */
const MEATBALLS = steps(
  { kind: "gather_equipment", text: "Finn frem utstyret.", equipment: ["Kniv", "Kjøkkenvekt"] },
  {
    text: "Finhakk løken, og ha den i løkbollen.",
    equipment: ["Kniv", "Skjærefjøl", "Løkbolle"],
    introducesContainers: [{ id: "lokbolle", label: "løkbolle" }],
  },
  {
    kind: "combine",
    text: "Bland kjøttet med løken i en stor bolle.",
    equipment: ["Stor bolle", "Kjøkkenvekt", "Sleiv", "Løkbolle"],
    introducesContainers: [{ id: "stor", label: "stor bolle" }],
    usesContainerIds: ["lokbolle"],
  },
  {
    kind: "cook",
    text: "Stek kakene i rikelig med smør i en varm stekepanne, til de er gjennomstekt.",
    equipment: ["Stekepanne", "Stekespade", "Kjøkkenvekt"],
    sensoryCue: "til kakene er gjennomstekt",
  },
);

describe("presentSteps", () => {
  it("viser verken beholdere, vanlig redskap eller gjentatte ferdighetstegn", () => {
    for (const { equipment, cue } of presentSteps(MEATBALLS)) {
      expect(equipment).toEqual([]);
      expect(cue).toBeUndefined();
    }
  });

  it("viser spesialutstyr og avgjørende størrelser første gang, når teksten ikke nevner dem", () => {
    const [first, second, third] = presentSteps(
      steps(
        { kind: "combine", text: "Kjør suppen jevn.", equipment: ["Stavmikser", "Kjele"] },
        { kind: "bake", text: "Hell røren i formen.", equipment: ["Brødform på 1,5 liter"] },
        { kind: "bake", text: "Stek brødet.", equipment: ["Brødform på 1,5 liter"] },
      ),
    );
    expect(first?.equipment).toEqual(["Stavmikser"]);
    expect(second?.equipment).toEqual(["Brødform på 1,5 liter"]);
    expect(third?.equipment).toEqual([]);
  });

  it("gjentar ikke en størrelse teksten alt oppgir", () => {
    const [step] = presentSteps(
      steps({
        kind: "cook",
        text: "Varm oljen i en stekepanne på 30 cm.",
        equipment: ["Stekepanne på 30 cm"],
      }),
    );
    expect(step?.equipment).toEqual([]);
  });

  it("beholder et ferdighetstegn som sier noe nytt", () => {
    const [step] = presentSteps(
      steps({ kind: "cook", text: "Stek løken i 5 minutter.", sensoryCue: "til den er blank" }),
    );
    expect(step?.cue).toBe("til den er blank");
  });
});

describe("withPresentedDetails", () => {
  it("beholder «finn frem»-stegene og rydder i resten", () => {
    const shown = withPresentedDetails(MEATBALLS);
    expect(shown).toHaveLength(MEATBALLS.length);
    expect(shown[0]?.equipment).toEqual(["Kniv", "Kjøkkenvekt"]);
    expect(shown.slice(1).flatMap((step) => step.equipment)).toEqual([]);
    expect(shown.at(-1)?.sensoryCue).toBeUndefined();
  });
});

describe("stepSections", () => {
  const titles = (...kinds: RecipeStep["kind"][]) =>
    stepSections(steps(...kinds.map((kind) => ({ kind })))).map(
      ({ title, steps: { length } }) => `${title} ${length}`,
    );

  it("samler en enkel oppskrift i én del", () => {
    expect(stepSections(MEATBALLS).map(({ title }) => title)).toEqual(["Tilbereding"]);
    expect(titles("prep", "measure", "cook", "serve")).toEqual(["Tilbereding 4"]);
  });

  it("gir forberedelsene egen del når flere ting må være klare først, som til wok", () => {
    expect(titles("prep", "prep", "prep", "cook", "cook")).toEqual([
      "Forberedelser 3",
      "Tilbereding 2",
    ]);
  });

  it("flytter aldri et steg: klargjøring mens noe koker, blir stående der den hører hjemme", () => {
    const sections = stepSections(
      steps(
        { kind: "cook", text: "Kok potetene." },
        { text: "Hakk løken imens." },
        { kind: "serve", text: "Server." },
      ),
    );
    expect(sections.flatMap((section) => section.steps.map(({ step }) => step.text))).toEqual([
      "Kok potetene.",
      "Hakk løken imens.",
      "Server.",
    ]);
  });

  it("er bare én del når alt er forberedelser", () => {
    expect(titles("prep", "prep", "prep")).toEqual(["Tilbereding 3"]);
  });
});

describe("preparationSpan", () => {
  const span = (...kinds: RecipeStep["kind"][]) =>
    preparationSpan(steps(...kinds.map((kind) => ({ kind }))));

  it("finner forberedelsene etter «finn frem»-stegene", () => {
    expect(
      span("gather_ingredients", "gather_equipment", "preheat", "prep", "prep", "cook", "serve"),
    ).toEqual({ start: 2, end: 5 });
  });

  it("tar ikke med klargjøring som gjøres mens noe koker", () => {
    expect(span("prep", "prep", "prep", "cook", "prep", "serve")).toEqual({ start: 0, end: 3 });
  });

  it("finnes ikke når oppskriften ikke har en egen del med forberedelser", () => {
    expect(span("gather_ingredients", "prep", "prep", "cook")).toBeUndefined();
    expect(span("prep", "prep", "prep")).toBeUndefined();
    expect(span()).toBeUndefined();
  });

  it("finnes ikke når et annet steg står mellom forberedelsene", () => {
    expect(span("prep", "gather_equipment", "prep", "prep", "cook")).toBeUndefined();
  });
});

describe("isRedundantSensoryCue", () => {
  it.each([
    ["til kakene er gjennomstekt", "Stek kakene til de er gjennomstekte."],
    ["til skivene er gylne på begge sider", "Stek brødskivene gyllenbrune på begge sider."],
    ["når vannet koker", "Kok opp vannet."],
    ["til hvitløken dufter", "Stek i omtrent 1 minutt, til den dufter."],
    ["til oljen er 190 grader", "Varm oljen til 190 °C."],
  ])("«%s» gjentar «%s»", (cue, instruction) => {
    expect(isRedundantSensoryCue(cue, instruction)).toBe(true);
  });

  it.each([
    ["til kjøttsaften er klar", "Stek kyllingen i 25 minutter."],
    ["til osten har smeltet og bobler", "Stek i ovnen i 15 minutter."],
    ["til en kniv glir lett inn", "Kok potetene i 20 minutter."],
    // Tall, nektelser og forbehold avgjør når man skal stoppe.
    ["til kjernetemperaturen er 70 °C", "Stek midt i ovnen på 200 °C til den er gjennomstekt."],
    ["til oljen er 180 °C", "Varm oljen til 190 °C."],
    ["til kjøttet ikke er rosa", "Stek det rosa kjøttet gjennom."],
    ["til eggene nesten har ønsket konsistens", "Rør til eggene har ønsket konsistens."],
  ])("«%s» sier noe mer enn «%s»", (cue, instruction) => {
    expect(isRedundantSensoryCue(cue, instruction)).toBe(false);
  });
});
