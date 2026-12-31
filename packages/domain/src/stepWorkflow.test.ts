import { describe, expect, it } from "vitest";
import { RecipeStep, type StepKind } from "./recipeStep";
import { workflowSignals, type WorkflowLine } from "./stepWorkflow";

type Draft = [kind: StepKind, text: string, positions?: number[], over?: object];

const signalsFor = (drafts: Draft[], lines: (string | WorkflowLine)[] = []) =>
  workflowSignals(
    drafts.map(([kind, text, positions = [], over = {}], order) =>
      RecipeStep.parse({
        id: `s-${order}`,
        order,
        kind,
        text,
        ingredientRefs: positions.map((recipeIngredientPosition) => ({ recipeIngredientPosition })),
        ...over,
      }),
    ),
    lines.map((line) => (typeof line === "string" ? { name: line } : line)),
  );

const PAN = [
  "paprika",
  "hvitløk",
  "aubergine",
  "sjampinjong",
  "brokkoli",
  "kikerter",
  "tomater",
  "ris",
];

/** Referansene i bestillingen, og retter der arbeidsflyten er en annen. Reglene er de samme for alle. */
describe("workflowSignals: fremgangsmåter som er gode å følge", () => {
  it.each<[string, Draft[], (string | WorkflowLine)[]]>([
    [
      "panne med tilsetninger til ulik tid og ris (auberginepanne)",
      [
        [
          "prep",
          "Skjær paprikaen i terninger og finhakk hvitløken. Ha begge deler i en bolle.",
          [0, 1],
        ],
        [
          "prep",
          "Del auberginen i fire på langs, og skjær den i skiver. Skjær sjampinjongene i skiver. Ha begge deler i en annen bolle.",
          [2, 3],
        ],
        ["prep", "Del brokkolien i små buketter, og ha dem i en egen bolle.", [4]],
        ["prep", "Skyll kikertene i et dørslag, og la dem renne av.", [5]],
        [
          "prep",
          "Gjør klar risen. Mål opp ris og vann etter anvisningen på pakken, og ha vannet i en kjele. Sjekk hvor lang koketid risen trenger.",
          [7],
        ],
        ["cook", "Fres paprikaen og hvitløken i olivenolje i 2 minutter.", [0, 1]],
        ["cook", "Tilsett auberginen og sjampinjongene, og stek dem i 5 minutter.", [2, 3]],
        [
          "cook",
          "Rør inn kikertene og tomatene. La det småkoke under lokk i 10–12 minutter.",
          [5, 6],
        ],
        ["cook", "Sett på risen.", [7]],
        ["cook", "Rør inn brokkolien, og la det småkoke i 8–10 minutter.", [4]],
        ["serve", "Server med risen."],
      ],
      PAN,
    ],
    [
      "enkel rett uten egen klargjøringsdel (frikadeller)",
      [
        ["prep", "Finhakk løken og eventuelt hvitløken.", [0, 1]],
        ["combine", "Bland kjøttet, løken og hvitløken i en stor bolle.", [0, 1, 2]],
        ["combine", "Form farsen til små, flate kaker, og legg dem på et fat.", [2]],
        ["cook", "Stek kakene i rikelig med smør til de er gjennomstekt."],
      ],
      ["løk", "hvitløk", "kjøtt"],
    ],
    [
      "wok der alt er klart før pannen er varm",
      [
        ["prep", "Skjær kjøttet i tynne strimler, og ha det i en bolle. Vask hendene.", [0]],
        ["prep", "Skjær gulrøttene i staver, og ha dem i en annen bolle.", [1]],
        ["prep", "Finhakk ingefæren og hvitløken. Hold dem for seg.", [2, 3]],
        ["combine", "Rør sammen soyasaus og vann i et målebeger.", [4]],
        ["cook", "Stek kjøttet på høy varme i 2 minutter.", [0]],
        ["cook", "Tilsett gulrøttene, og stek i 2 minutter.", [1]],
        ["cook", "Tilsett ingefæren, hvitløken og sausen.", [2, 3, 4]],
      ],
      ["kjøtt", "gulrot", "ingefær", "hvitløk", "soyasaus"],
    ],
    [
      "langtidskokt gryte der ventetiden brukes",
      [
        ["cook", "Brun kjøttet, og la det småkoke under lokk i 2 timer.", [0]],
        ["prep", "Skrell og skjær rotgrønnsakene i biter mens gryten koker.", [1]],
        ["cook", "Tilsett rotgrønnsakene, og kok dem møre.", [1]],
      ],
      ["kjøtt", "rotgrønnsaker"],
    ],
    [
      "baking der bare ovnen og formen haster",
      [
        ["preheat", "Sett ovnen på 175 °C, og smør en brødform."],
        ["combine", "Mos bananene i en stor bolle.", [0]],
        ["combine", "Rør inn egget og melet.", [1, 2]],
        ["bake", "Stek brødet i 60 minutter."],
      ],
      ["banan", "egg", "mel"],
    ],
  ])("ingen merker: %s", (_, drafts, lines) => {
    expect(signalsFor(drafts, lines)).toEqual([]);
  });
});

describe("workflowSignals: det overkorrigeringen ga", () => {
  const signals = signalsFor(
    [
      [
        "prep",
        "Skjær paprikaen i terninger og finhakk hvitløken. Skjær auberginen og sjampinjongene i skiver, og del brokkolien i små buketter.",
        [0, 1, 2, 3, 4],
      ],
      ["cook", "Fres paprikaen og hvitløken.", [0, 1]],
      ["cook", "Tilsett auberginen og sjampinjongene, og stek dem i 5 minutter.", [2, 3]],
      [
        "cook",
        "Hell av væsken fra kikertene, og rør dem inn sammen med tomatene. La det småkoke i 10–12 minutter. Kok risen imens.",
        [5, 6, 7],
      ],
      ["cook", "Rør inn brokkolien.", [4]],
    ],
    PAN,
  );

  it("finner det som ikke er holdt fra hverandre, klargjøringen midt i steketiden og risen som ble gjemt", () => {
    expect(signals).toEqual([
      "Steg 1 klargjør ting som brukes til ulik tid, uten å si hvor de legges: paprika og hvitløk i steg 2; aubergine og sjampinjong i steg 3; brokkoli i steg 5.",
      "Steg 4 har klargjøring etter at varmebehandlingen er i gang: «Hell av væsken».",
      "Steg 4 starter noe nytt inne i et annet steg: «Kok risen imens.»",
    ]);
  });

  it("finner osten lista vil ha revet, men som ingen steg river", () => {
    const lasagne = (text: string, line: object = {}) =>
      signalsFor([["bake", text, [0]]], [{ name: "mozzarella", form: "revet", ...line }]);
    expect(lasagne("Strø over mozzarellaen, og stek i 30 minutter.")).toEqual([
      "mozzarella skal være revet, men ingen steg gjør det.",
    ]);
    expect(lasagne("Riv mozzarellaen, og strø den over.")).toEqual([]);
  });
});
