import { describe, expect, it } from "vitest";
import {
  completeGeneratedSteps,
  deriveRecipeEquipment,
  foodNamedContainers,
  gatheredEquipment,
  type StepLine,
} from "./generatedSteps";
import { RecipeIngredient } from "./recipe";
import { RecipeStep, type StepKind } from "./recipeStep";
import { stepSections } from "./recipeStepPresentation";

const lineOf = (canonicalName: string, over: object): StepLine => ({
  line: RecipeIngredient.parse({ ingredientId: `ing-${canonicalName.toLowerCase()}`, ...over }),
  ingredient: { canonicalName },
});
const line = (canonicalName: string, over: object = {}): StepLine =>
  lineOf(canonicalName, {
    displayQuantity: 250,
    displayUnit: "g",
    canonicalQuantity: 250,
    canonicalUnit: "g",
    ...over,
  });
const unspecified = (canonicalName: string, over: object = {}): StepLine =>
  lineOf(canonicalName, { unspecifiedQuantity: true, ...over });
const step = (order: number, kind: StepKind, text: string, over: object = {}): RecipeStep =>
  RecipeStep.parse({ id: `s-${order}`, order, kind, text, ...over });
const refs = (...positions: number[]) =>
  positions.map((recipeIngredientPosition) => ({ recipeIngredientPosition }));

describe("deriveRecipeEquipment", () => {
  it("tar unionen over alle steg, uten gjentakelser og i rekkefølge", () => {
    const equipment = [["Kniv", "Skjærefjøl"], ["Skjærefjøl ", "Kjele"], []];
    expect(deriveRecipeEquipment(equipment.map((names) => ({ equipment: names })))).toEqual([
      "Kniv",
      "Skjærefjøl",
      "Kjele",
    ]);
  });
});

describe("completeGeneratedSteps: enkel rett (frikadeller)", () => {
  const lines = [
    line("Kalvekjøtt", { form: "kvernet" }),
    line("Løk", { displayQuantity: 1, displayUnit: "stk", canonicalQuantity: 100 }),
    unspecified("Hvitløk", { optional: true }),
    line("Smør", {
      displayQuantity: 29,
      canonicalQuantity: 29,
      note: "anslått mengde (kilden oppgir ingen); rikelig, til steking",
    }),
  ];
  const steps = completeGeneratedSteps(
    [
      // Eldre svar kan ha «finn frem»-steg. De erstattes.
      step(0, "gather_ingredients", "Finn frem 29 g smør.", { ingredientRefs: refs(3) }),
      step(1, "prep", "Finhakk løken og eventuelt hvitløken.", {
        ingredientRefs: refs(1, 2),
        equipment: ["Kniv", "Skjærefjøl"],
      }),
      step(2, "combine", "Bland kjøttet og løken i en stor bolle.", {
        ingredientRefs: refs(0, 1),
        equipment: ["Stor bolle", "Kjøkkenvekt"],
        dependsOn: ["s-1", "s-0"],
      }),
      step(3, "cook", "Stek kakene i rikelig med smør til de er gjennomstekt.", {
        ingredientRefs: [{ recipeIngredientPosition: 3, displayQuantity: 29, displayUnit: "g" }],
        equipment: ["Stekepanne", "Stekespade", "Kjøkkenvekt"],
        sensoryCue: "til kakene er gjennomstekt",
      }),
    ],
    lines,
  );

  it("legger til «finn frem»-stegene av ingrediensene og utstyret", () => {
    expect(steps.map(({ kind }) => kind)).toEqual([
      "gather_ingredients",
      "gather_equipment",
      "prep",
      "combine",
      "cook",
    ]);
    expect(steps.map(({ order }) => order)).toEqual([0, 1, 2, 3, 4]);
    expect(steps[0]?.ingredientRefs).toEqual([
      { recipeIngredientPosition: 0, displayQuantity: 250, displayUnit: "g" },
      { recipeIngredientPosition: 1, displayQuantity: 1, displayUnit: "stk" },
      { recipeIngredientPosition: 2 },
      // Et beregningsanslag er ikke noe man finner frem i gram.
      { recipeIngredientPosition: 3 },
    ]);
    expect(steps[1]?.equipment).toEqual(deriveRecipeEquipment(steps.slice(2)));
    expect(steps[3]?.dependsOn).toEqual(["s-1"]);
  });

  it("ber ikke om vekt eller mengde for et beregningsanslag, og gjentar ikke instruksen", () => {
    const fry = steps.at(-1)!;
    expect(fry.equipment).toEqual(["Stekepanne", "Stekespade"]);
    expect(fry.ingredientRefs).toEqual([{ recipeIngredientPosition: 3 }]);
    expect(fry.sensoryCue).toBeUndefined();
    // Kjøttet er oppgitt i gram, så vekten hører til der.
    expect(steps[3]?.equipment).toContain("Kjøkkenvekt");
  });

  it("vises som én del", () => {
    expect(stepSections(steps).map(({ title }) => title)).toEqual(["Tilbereding"]);
  });
});

describe("completeGeneratedSteps: rett der klargjøring har en hensikt (wok)", () => {
  const lines = ["Kyllingfilet", "Paprika", "Ingefær", "Soyasaus"].map((name) => line(name));
  const steps = completeGeneratedSteps(
    [
      step(0, "prep", "Skjær kyllingen i strimler, og vend den i soyasaus i en bolle.", {
        ingredientRefs: refs(0, 3),
        equipment: ["Bolle"],
        introducesContainers: [{ id: "marinade", label: "bolle" }],
      }),
      step(1, "prep", "Skjær paprikaen i tynne strimler, og legg den klar."),
      step(2, "prep", "Finhakk ingefæren, og legg den klar for seg."),
      step(3, "cook", "Stek kyllingen på høy varme i en wokpanne i 3 minutter.", {
        equipment: ["Wok"],
        usesContainerIds: ["marinade", "finnes-ikke"],
      }),
      step(4, "cook", "Tilsett ingefæren og paprikaen. Hell alt i en kjele med lokk."),
    ],
    lines,
  );

  it("beholder klargjøringen, beholderen og den egne delen", () => {
    expect(stepSections(steps).map(({ title, steps: own }) => [title, own.length])).toEqual([
      ["Forberedelser", 3],
      ["Tilbereding", 2],
    ]);
    expect(steps[2]?.text).toContain("i en bolle");
    expect(steps[5]?.usesContainerIds).toEqual(["marinade"]);
  });

  it("legger til kokekar teksten nevner, så oversikten er komplett", () => {
    expect(steps[1]?.equipment).toEqual(["Bolle", "Wok", "kjele"]);
  });
});

describe("completeGeneratedSteps: flere like ting samtidig", () => {
  const equipmentOf = (...steps: [string, string[]][]) =>
    gatheredEquipment(
      completeGeneratedSteps(
        steps.map(([text, equipment], index) => step(index, "prep", text, { equipment })),
        [line("Løk")],
      ),
    );

  it("teller bollene teksten tar i bruk", () => {
    expect(
      equipmentOf(
        ["Skjær paprikaen, og ha den i en bolle.", ["kniv", "bolle"]],
        ["Skjær soppen, og ha den i en annen bolle.", ["kniv", "bolle"]],
        ["Del brokkolien, og ha den i en egen bolle.", ["kniv", "bolle"]],
      ),
    ).toEqual(["kniv", "3 boller"]);
  });

  it("teller ikke den samme bollen to ganger, og øker ikke et antall som alt står der", () => {
    expect(
      equipmentOf(
        ["Bland alt i en stor bolle.", ["stor bolle"]],
        ["Rør i bollen.", ["stor bolle"]],
      ),
    ).toEqual(["stor bolle"]);
    expect(
      equipmentOf(["Legg kikertene og linsene i vann i hver sin bolle.", ["2 boller"]]),
    ).toEqual(["2 boller"]);
    expect(equipmentOf(["Legg filetene i en ildfast form.", ["ildfast form"]])).toEqual([
      "ildfast form",
    ]);
  });

  it("legger til en vanlig bolle ved siden av den store", () => {
    expect(
      equipmentOf(["Bland alt i en stor bolle.", ["stor bolle"]], ["Ha soppen i en bolle.", []]),
    ).toEqual(["stor bolle", "bolle"]);
  });
});

describe("fremgangsmåtene Kunnskap har godkjent som fasit på nivået (#959)", () => {
  it.each([
    [
      "laks med panko",
      ["Laks", "Hvetemel", "Panko", "Sitronsaft"],
      [
        "Bland hvetemel, salt og pepper i en vid form. Ha pankoen i en annen form og sitronsaften i en stor bolle.",
        "Vend laksen først i melblandingen, så i sitronsaften og til slutt i pankoen.",
      ],
    ],
    [
      "søtpotetfries",
      ["Søtpotet", "Lønnesirup", "Brunt sukker", "Kanel"],
      [
        "Rør sammen lønnesirup og vaniljeekstrakt i en stor kjele, og sett den til side. Bland brunt sukker, kanel og en klype salt i en liten bolle.",
        "Dryss sukkerblandingen over når alle søtpotetene er stekt.",
      ],
    ],
    [
      "koshary",
      ["Kikerter", "Linser", "Ris", "Makaroni"],
      [
        "Legg kikertene og linsene i vann over natten, i hver sin bolle.",
        "Legg ris, linser og makaroni lagvis i en stor boks, med kikertene øverst.",
        "Ha omtrent 355 ml av risblandingen i hver skål, hell over saus, og topp med 1 ss stekt løk.",
      ],
    ],
    [
      "kylling i folie",
      ["Kyllingfilet", "Dill", "Hvitløk", "Cherrytomater"],
      [
        "Finhakk dillen og hvitløken. Bland alt med saltet i en middels stor bolle.",
        "Bland tomatene med olivenoljen og 1 ts av dillblandingen i en liten bolle.",
      ],
    ],
  ])(
    "%s: beholderne som har en hensikt, avvises ikke og er med i oversikten",
    (_, names, texts) => {
      expect(foodNamedContainers(texts, names)).toEqual([]);
      const completed = completeGeneratedSteps(
        texts.map((text, order) => step(order, "combine", text)),
        names.map((name) => line(name)),
      );
      expect(completed.slice(2).map(({ text }) => text)).toEqual(texts);
      expect(completed[1]?.equipment).toContainEqual(
        expect.stringMatching(/^(?:bolle|2 boller)$/u),
      );
    },
  );
});

describe("foodNamedContainers", () => {
  const names = [
    ...["Løk", "Hvitløk", "Kikerter", "Egg", "Salat", "Vann"],
    ...["Kvernet kjøtt", "Fisk", "Kylling", "Potet", "Kanel", "Hvetemel", "Soyasaus"],
  ];
  it.each([
    ["Hakk løken, og ha den i løkbollen.", "løkbollen"],
    ["Tilsett innholdet i hvitløksskålen.", "innholdet i hvitløksskålen"],
    ["Hell kikertbollen i gryten.", "kikertbollen"],
    ["Ta brødsmulene fra den lille løkbollen.", "løkbollen"],
    ["Rør inn løkbollen.", "løkbollen"],
    ["Visp i en eggebolle.", "eggebolle"],
    ["Rør inn krydderskålen.", "krydderskålen"],
    ["Hell innholdet i den lille skålen over.", "innholdet i den lille skålen"],
  ])("finner beholderen i «%s»", (text, expected) => {
    expect(foodNamedContainers([text], names)[0]).toBe(expected);
  });

  it.each([
    "Bland alt i en stor bolle.",
    "Ha pankoen i en annen form og sitronsaften i en stor bolle.",
    "Server i suppeskåler, med salatbollen ved siden av.",
    "Mål opp vannet i et målebeger, og hell det i vannglass.",
    "Hell sausen tilbake i kjelen.",
    "Rør sammen dressingen i sauseskålen.",
    // Mat som heter «-boller».
    "Stek kjøttbollene i smør.",
    "Form fiskebollene, og legg dem i sausen.",
    "Ha kyllingbollene i gryten, og kok potetbollene.",
    "Pensle kanelbollene, og sett hver kanelbolle på brettet.",
    "Stek hvetebollene i 10 minutter, og ha skinke i hvetebollen.",
    "Del kjøttbollen i to.",
    "Bruk et eggeglass til å ta tiden.",
  ])("godtar «%s»", (text) => {
    expect(foodNamedContainers([text], names)).toEqual([]);
  });
});
