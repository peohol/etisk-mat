import { describe, expect, it } from "vitest";
import { RecipeStep, type StepKind } from "./recipeStep";
import {
  applyFlowSheet,
  describeStepFlow,
  flowSheetOf,
  stepFlowProblems,
  waitAdvice,
  withUsableFlow,
  type RunningWait,
} from "./stepFlow";

type Options = { self?: true; early?: true; over?: object };
/** Steg nummer = plassen i lista fra 1. `after` og minuttene er satt for hånd etter oppskriften. */
type Draft = [kind: StepKind, text: string, after: number[], high: number, options?: Options];

const build = (drafts: Draft[]): RecipeStep[] => [
  RecipeStep.parse({ id: "finn", order: 0, kind: "gather_equipment", text: "Finn frem." }),
  ...drafts.map(([kind, text, after, high, { self, early, over } = {}], index) =>
    RecipeStep.parse({
      id: `s${index + 1}`,
      order: index + 1,
      kind,
      text,
      dependsOn: after.map((number) => `s${number}`),
      flow: { activeMinutes: { low: 1, high }, unattended: !!self, flexible: !!early },
      ...over,
    }),
  ),
];

const CHICKPEA_STEW = build([
  ["prep", "Legg kikertene i vann i 12 timer.", [], 3, { self: true }],
  ["cook", "Kok kikertene i 40 minutter.", [1], 4, { self: true }],
  ["prep", "Hakk løken, og ha den i en gryte.", [], 4, { early: true }],
  ["prep", "Hakk grønnsakene.", [], 12, { early: true }],
  ["prep", "La kikertene renne av.", [2, 3], 3],
  ["measure", "Mål opp ris og vann.", [], 4, { early: true }],
  ["cook", "Kok løken myk.", [5], 6],
  ["cook", "Sett risen til koking.", [6], 3, { self: true }],
  ["cook", "Kok grønnsakene i 10 minutter.", [4, 7], 3, { self: true }],
  ["serve", "Server med risen.", [8, 9], 2],
]);

const advise = (
  steps: RecipeStep[],
  next: number,
  running: Record<number, number | undefined>,
  done = next - 1,
  /** Hele ventetiden i minutter, når den er en annen enn det som er igjen. */
  total?: number,
) =>
  waitAdvice(steps, {
    nextStepId: `s${next}`,
    doneStepIds: new Set(Array.from({ length: done }, (_, index) => `s${index + 1}`)),
    running: Object.entries(running).map(([number, minutes]): RunningWait => ({
      stepId: `s${number}`,
      secondsLeft: minutes === undefined ? undefined : minutes * 60,
      ...(total === undefined ? {} : { totalSeconds: total * 60 }),
    })),
  });

describe("rådet mens noe venter", () => {
  it("sier at neste steg kan gjøres nå når det ikke trenger det som koker", () => {
    expect(advise(CHICKPEA_STEW, 3, { 2: 38 })).toEqual({ kind: "continue", waitingFor: "s2" });
  });

  it("foreslår å måle opp risen mens kikertene koker ferdig", () => {
    const advice = advise(CHICKPEA_STEW, 5, { 2: 15 });
    expect(advice).toMatchObject({
      kind: "wait",
      waitingFor: "s2",
      suggestion: { id: "s6" },
    });
  });

  it("foreslår noe bare når en fjerdedel av tiden blir til overs, og det er mer enn fem minutter igjen", () => {
    // Risen tar inntil fire minutter.
    expect(advise(CHICKPEA_STEW, 5, { 2: 5.4 })).toHaveProperty("suggestion");
    expect(advise(CHICKPEA_STEW, 5, { 2: 5.3 })).not.toHaveProperty("suggestion");
    const quick = build([
      ["cook", "Kok.", [], 1, { self: true }],
      ["combine", "Bland.", [1], 1],
      ["prep", "Hakk persillen.", [], 1, { early: true }],
      ["serve", "Server.", [2, 3], 1],
    ]);
    expect(advise(quick, 2, { 1: 5 })).toEqual({ kind: "wait", waitingFor: "s1" });
    expect(advise(quick, 2, { 1: 5.1 })).toHaveProperty("suggestion");
  });

  it("foreslår ikke å hakke grønnsaker under tolv timers bløtlegging", () => {
    expect(advise(CHICKPEA_STEW, 2, { 1: 700 })).toEqual({ kind: "wait", waitingFor: "s1" });
    expect(advise(CHICKPEA_STEW, 2, { 1: 120 })).toHaveProperty("suggestion");
    // Heller ikke når det nærmer seg slutten, for kokken har gått fra kjøkkenet.
    expect(advise(CHICKPEA_STEW, 2, { 1: 60 }, 1, 720)).toEqual({
      kind: "wait",
      waitingFor: "s1",
    });
  });

  it("sier ikke at ovnen kan settes på nå mens laksen tiner til i morgen", () => {
    const salmon = build([
      ["wait", "Tin laksen i kjøleskapet.", [], 2, { self: true }],
      ["preheat", "Sett ovnen på 200 °C.", [], 1, { self: true }],
      ["cook", "Sett risen til koking.", [], 2, { self: true }],
      ["bake", "Sett laksen i ovnen.", [1, 2], 2, { self: true }],
      ["serve", "Server.", [3, 4], 1],
    ]);
    expect(advise(salmon, 2, { 1: 720 })).toBeUndefined();
    expect(advise(salmon, 2, { 1: 60 }, 1, 720)).toBeUndefined();
    expect(advise(salmon, 2, { 1: 120 })).toMatchObject({ kind: "continue" });
  });

  it("foreslår å skjære garnityret til gazpachoen mens brødet ligger i vann, men ikke i siste liten", () => {
    const gazpacho = build([
      ["wait", "La brødet ligge i vann i 30 minutter.", [], 2, { self: true }],
      ["prep", "Skåld og skrell tomatene.", [], 15, { early: true }],
      ["combine", "Kjør alt glatt med brødet.", [1, 2], 5],
      ["prep", "Skjær garnityret.", [], 10, { early: true }],
      ["serve", "Server.", [3, 4], 2],
    ]);
    // Ti minutter av 13,4 gir 25 prosent til overs, og av 13 ikke.
    expect(advise(gazpacho, 3, { 1: 13.4 })).toMatchObject({ suggestion: { id: "s4" } });
    expect(advise(gazpacho, 3, { 1: 13 })).not.toHaveProperty("suggestion");
  });

  it("tier når kokken må stå ved noe, også når noe annet passer seg selv", () => {
    const pan = build([
      ["cook", "Sett risen til koking.", [], 2, { self: true }],
      ["cook", "Stek i 5 minutter. Rør ofte.", [], 6],
      ["combine", "Bland.", [1, 2], 2],
      ["prep", "Hakk persillen.", [], 1, { early: true }],
      ["serve", "Server.", [3, 4], 1],
    ]);
    expect(advise(pan, 3, { 2: 5 })).toBeUndefined();
    expect(advise(pan, 3, { 1: 15, 2: 5 })).toBeUndefined();
    expect(advise(pan, 3, { 1: 15 })).toHaveProperty("suggestion");
  });

  it("oppfordrer ikke til et steg som varer lenger enn ventetiden", () => {
    const lasagne = build([
      ["cook", "La tomatsausen småkoke i 10 minutter.", [], 5, { self: true }],
      ["cook", "Lag hvit saus. Rør hele tiden.", [], 10],
      ["combine", "Legg lagvis.", [1, 2], 8],
    ]);
    expect(advise(lasagne, 2, { 1: 10 })).toMatchObject({ kind: "continue" });
    expect(advise(lasagne, 2, { 1: 9 })).toBeUndefined();
  });

  it("lar den timeren som ringer først, sette grensen", () => {
    // Kikertene har lenge igjen, men risen ringer snart.
    expect(advise(CHICKPEA_STEW, 5, { 2: 30, 8: 5.2 })).toEqual({ kind: "wait", waitingFor: "s2" });
  });

  it("teller bare ventetid kokken har startet: ferdigkokte kikerter har ingen", () => {
    expect(advise(CHICKPEA_STEW, 5, {})).toBeUndefined();
  });

  it("gjetter ikke når en timer står på pause", () => {
    expect(advise(CHICKPEA_STEW, 5, { 2: undefined })).toEqual({ kind: "wait", waitingFor: "s2" });
  });

  it("foreslår ikke noe som alt er gjort, eller som mangler noe", () => {
    const done = waitAdvice(CHICKPEA_STEW, {
      nextStepId: "s5",
      doneStepIds: new Set(["s1", "s2", "s3", "s4", "s6"]),
      running: [{ stepId: "s2", secondsLeft: 1800 }],
    });
    expect(done).toEqual({ kind: "wait", waitingFor: "s2" });
  });

  it("foreslår ikke et steg som venter på nedtellingen gjennom et steg kokken har gått forbi", () => {
    const dough = build([
      ["wait", "La deigen heve.", [], 2, { self: true }],
      ["prep", "Kjevle ut deigen.", [1], 5],
      ["prep", "Stikk ut kjeks.", [2], 5, { early: true }],
      ["serve", "Server.", [3], 1],
    ]);
    expect(advise(dough, 3, { 1: 30 })).toEqual({ kind: "wait", waitingFor: "s1" });
  });

  it("sier ingenting om oppskrifter uten rekkefølge", () => {
    const plain = CHICKPEA_STEW.map(({ flow: _flow, ...step }) => step);
    expect(advise(plain, 5, { 2: 30 })).toBeUndefined();
  });
});

describe("kontrollen av rekkefølgen", () => {
  const problemsOf = (drafts: Draft[]) => stepFlowProblems(build(drafts));

  it("godtar en rekkefølge som henger sammen, og en merknad ingen venter på", () => {
    expect(stepFlowProblems(CHICKPEA_STEW)).toEqual([]);
    expect(
      problemsOf([
        ["prep", "Hakk.", [], 1],
        ["note", "Holder seg i to dager.", [], 1],
        ["serve", "Server.", [1], 1],
      ]),
    ).toEqual([]);
  });

  it("finner et steg ingen venter på, og en avhengighet fremover", () => {
    expect(
      problemsOf([
        ["cook", "Kok suppen.", [], 1, { self: true }],
        ["prep", "Hakk.", [3], 1],
        ["serve", "Server.", [2], 1],
      ]),
    ).toEqual([
      "Ingen senere steg venter på steg 1.",
      "Steg 2 venter på «s3», som ikke er et tidligere steg.",
    ]);
  });

  it.each(["preheat", "cook", "bake", "serve"] as const)(
    "lar aldri %s gjøres på forhånd",
    (kind) => {
      expect(problemsOf([[kind, "Gjør det.", [], 1, { early: true }]])).toHaveLength(1);
    },
  );

  it("finner to steg med samme id, for da er det uklart hva det ventes på", () => {
    const [gather, first, ...rest] = CHICKPEA_STEW;
    const twice = [gather!, { ...first!, id: "s2" }, ...rest];
    expect(stepFlowProblems(twice)).toContain("Steg 1 har samme id som et senere steg.");
  });

  it("finner et steg som henter fra en bolle uten å vente på den", () => {
    const bowl = { introducesContainers: [{ id: "b", label: "bolle" }] };
    expect(
      problemsOf([
        ["prep", "Hakk.", [], 1, { over: bowl }],
        ["cook", "Stek.", [], 1, { over: { usesContainerIds: ["b"] } }],
        ["serve", "Server.", [1, 2], 1],
      ]),
    ).toEqual(["Steg 2 henter fra steg 1, men venter ikke på det."]);
  });

  it("fjerner opplysningene når ett steg mangler dem, og lar resten stå", () => {
    const [gather, first, ...rest] = CHICKPEA_STEW;
    const broken = [gather!, { ...first!, flow: undefined }, ...rest];
    const kept = withUsableFlow(broken);
    expect(kept.every(({ flow }) => flow === undefined)).toBe(true);
    expect(kept.map(({ text }) => text)).toEqual(CHICKPEA_STEW.map(({ text }) => text));
    expect(withUsableFlow(CHICKPEA_STEW)).toEqual(CHICKPEA_STEW);
  });

  it("regner en ugyldig verdi som manglende, så steget fortsatt er gyldig", () => {
    const step = { ...CHICKPEA_STEW[1]!, flow: { activeMinutes: { low: 9, high: 1 } } };
    expect(RecipeStep.parse(step).flow).toBeUndefined();
  });
});

describe("rekkefølgen som en liste", () => {
  const plain = CHICKPEA_STEW.map(({ flow: _flow, ...step }) => ({ ...step, dependsOn: [] }));
  const sheet = flowSheetOf(CHICKPEA_STEW)!;

  it("gir de samme stegene tilbake", () => {
    expect(sheet[4]).toMatchObject({ text: "La kikertene renne av.", after: [2, 3] });
    expect(applyFlowSheet(plain, sheet)).toEqual({ steps: CHICKPEA_STEW, problems: [] });
    expect(flowSheetOf(plain)).toBeUndefined();
  });

  it("avviser en annen tekst, et annet antall steg og et nummer som ikke finnes", () => {
    const [first, ...rest] = sheet;
    expect(applyFlowSheet(plain, [{ ...first!, text: "Noe annet." }, ...rest])).not.toHaveProperty(
      "steps",
    );
    expect(applyFlowSheet(plain, rest).problems).toEqual([
      "Oppskriften har 10 steg, men fila har 9.",
    ]);
    expect(applyFlowSheet(plain, [{ ...first!, after: [99] }, ...rest]).problems).toEqual([
      "Steg 1 venter på «steg 99», som ikke er et tidligere steg.",
    ]);
  });

  it("kan leses av den som kontrollerer", () => {
    expect(describeStepFlow(CHICKPEA_STEW).slice(1, 3)).toEqual([
      "venter på steg 1; hendene er opptatt i omtrent 1–4 min; passer seg selv etterpå",
      "venter ikke på noe; hendene er opptatt i omtrent 1–4 min; kan gjøres tidligere",
    ]);
  });
});
