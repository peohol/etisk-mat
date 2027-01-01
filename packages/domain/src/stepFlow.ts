import { z } from "zod";
import { StepFlow, type RecipeStep, type StepKind } from "./recipeStep";
import { instructionSteps } from "./recipeStepEditing";

/**
 * Rekkefølgen i fremgangsmåten som data: hva som må være ferdig først, hva som passer seg selv, og hva som kan gjøres
 * tidligere (ADR 20270101-6wx4). Alt her er faste regler. Mangler noe, eller henger det ikke sammen, brukes ingenting av
 * det, og matlagingen går steg for steg som før. Rene funksjoner.
 */

/** Krever varme, eller skal skje til rett tid, så det tas aldri på forhånd. */
const FIXED_IN_TIME: ReadonlySet<StepKind> = new Set(["preheat", "cook", "bake", "serve"]);

/** Alt steget trenger, direkte og gjennom andre steg. */
function requiredSteps(step: RecipeStep, byId: ReadonlyMap<string, RecipeStep>): Set<string> {
  const required = new Set<string>();
  const visit = ({ dependsOn }: RecipeStep) => {
    for (const id of dependsOn) {
      const other = byId.get(id);
      if (other === undefined || required.has(id)) continue;
      required.add(id);
      visit(other);
    }
  };
  visit(step);
  return required;
}

const byStepId = (steps: readonly RecipeStep[]) => new Map(steps.map((step) => [step.id, step]));

/** Har noen av stegene opplysninger om rekkefølgen? Skiller «ikke vurdert» fra «vurdert, men feil». */
export const hasStepFlow = (steps: readonly RecipeStep[]): boolean =>
  steps.some(({ flow }) => flow !== undefined);

/** Det som må rettes før rekkefølgen kan brukes. Stegene telles slik leseren ser dem, fra 1. */
export function stepFlowProblems(steps: readonly RecipeStep[]): string[] {
  const ordered = instructionSteps(steps);
  if (ordered.length === 0) return ["Oppskriften har ingen steg."];
  const byId = byStepId(ordered);
  const numberOf = new Map(ordered.map(({ id }, index) => [id, index + 1]));
  const needed = new Set(ordered.flatMap(({ dependsOn }) => dependsOn));

  return ordered.flatMap((step, index) => {
    const name = `Steg ${index + 1}`;
    if (step.flow === undefined)
      return [`${name} mangler aktiv tid, tilsyn og om det kan flyttes.`];
    const required = requiredSteps(step, byId);
    const providers = ordered
      .slice(0, index)
      .filter(({ introducesContainers }) =>
        introducesContainers.some(({ id }) => step.usesContainerIds.includes(id)),
      );
    return [
      ...(numberOf.get(step.id) === index + 1 ? [] : [`${name} har samme id som et senere steg.`]),
      ...step.dependsOn
        .filter((id) => (numberOf.get(id) ?? Infinity) > index)
        .map((id) => `${name} venter på «${id}», som ikke er et tidligere steg.`),
      ...providers
        .filter(({ id }) => !required.has(id))
        .map(({ id }) => `${name} henter fra steg ${numberOf.get(id)}, men venter ikke på det.`),
      ...(step.flow.flexible && FIXED_IN_TIME.has(step.kind)
        ? [`${name} er forvarming, koking, steking eller servering og kan ikke gjøres på forhånd.`]
        : []),
      ...(index < ordered.length - 1 && step.kind !== "note" && !needed.has(step.id)
        ? [`Ingen senere steg venter på steg ${index + 1}.`]
        : []),
    ];
  });
}

const withoutFlow = ({ flow: _flow, ...step }: RecipeStep): RecipeStep => step;

/** Stegene, uten opplysningene om rekkefølgen når de ikke henger sammen. Teksten og resten er uendret. */
export const withUsableFlow = (steps: readonly RecipeStep[]): RecipeStep[] =>
  hasStepFlow(steps) && stepFlowProblems(steps).length > 0 ? steps.map(withoutFlow) : [...steps];

/**
 * Rekkefølgen for en oppskrift som alt er skrevet, slik et menneske leser den: ett element per steg, og `after` er
 * stegnumrene fra 1. Teksten følger med, så opplysningene aldri havner på en annen fremgangsmåte.
 */
export const StepFlowSheet = z
  .array(
    StepFlow.extend({
      text: z.string().min(1),
      after: z.array(z.number().int().positive()),
    }).strict(),
  )
  .min(1);
export type StepFlowSheet = z.infer<typeof StepFlowSheet>;

/** Rekkefølgen stegene har, eller `undefined` når den mangler eller ikke henger sammen. */
export function flowSheetOf(steps: readonly RecipeStep[]): StepFlowSheet | undefined {
  if (stepFlowProblems(steps).length > 0) return undefined;
  const ordered = instructionSteps(steps);
  const numberOf = new Map(ordered.map(({ id }, index) => [id, index + 1]));
  return ordered.map(({ text, dependsOn, flow }) => ({
    text,
    after: dependsOn.map((id) => numberOf.get(id)!),
    ...flow!,
  }));
}

/** Rekkefølgen i ord, én linje per steg, for den som kontrollerer den. Tom når den ikke kan brukes. */
export const describeStepFlow = (steps: readonly RecipeStep[]): string[] =>
  (flowSheetOf(steps) ?? []).map(({ after, activeMinutes: { low, high }, unattended, flexible }) =>
    [
      after.length > 0 ? `venter på steg ${after.join(", ")}` : "venter ikke på noe",
      `hendene er opptatt i omtrent ${low === high ? low : `${low}–${high}`} min`,
      ...(unattended ? ["passer seg selv etterpå"] : []),
      ...(flexible ? ["kan gjøres tidligere"] : []),
    ].join("; "),
  );

/** Stegene med rekkefølgen lagt inn, eller hva som må rettes. */
export function applyFlowSheet(
  steps: readonly RecipeStep[],
  sheet: StepFlowSheet,
): { steps: RecipeStep[]; problems: [] } | { problems: string[] } {
  const ordered = instructionSteps(steps);
  if (ordered.length !== sheet.length)
    return { problems: [`Oppskriften har ${ordered.length} steg, men fila har ${sheet.length}.`] };
  const problems = ordered.flatMap(({ text }, index) =>
    text === sheet[index]!.text
      ? []
      : [`Steg ${index + 1} har en annen tekst i oppskriften: «${text}»`],
  );
  const rows = new Map(ordered.map(({ id }, index) => [id, sheet[index]!]));
  const next = steps.map((step): RecipeStep => {
    const row = rows.get(step.id);
    if (row === undefined) return step;
    const { text: _text, after, ...flow } = row;
    return {
      ...step,
      // Et nummer som ikke finnes, blir stående, så kontrollen under sier fra om det.
      dependsOn: after.map((number) => ordered[number - 1]?.id ?? `steg ${number}`),
      flow,
    };
  });
  problems.push(...stepFlowProblems(next));
  return problems.length > 0 ? { problems } : { steps: next, problems: [] };
}

/** En nedtelling som går nå. */
export interface RunningWait {
  stepId: string;
  /** `undefined` når den står på pause. */
  secondsLeft: number | undefined;
  /** Hele ventetiden, også det som er gått. Utelatt når den ikke er kjent. */
  totalSeconds?: number;
}

export type WaitAdvice =
  /** Noe står og passer seg selv, og neste steg trenger det ikke. */
  | { kind: "continue"; waitingFor: string }
  /** Neste steg må vente på dette. `suggestion` er noe som trygt kan gjøres imens, når det finnes. */
  | { kind: "wait"; waitingFor: string; suggestion?: RecipeStep };

/**
 * Et forslag skal aldri gi tidspress. Den lengste tiden er regnet for en uøvd kokk, og selv da er det en fjerdedel av tiden
 * til overs. Den som arbeider langsomt og har lite tid igjen, får derfor ikke forslaget.
 */
const LONGEST_SHARE = 0.75;
/** Med så lite tid igjen er det best å bare vente. */
const SHORTEST_WAIT_SECONDS = 5 * 60;
/** Under en lengre ventetid enn dette, som bløtlegging over natten, går kokken fra kjøkkenet. Det gjelder til den er over. */
const LONGEST_WAIT_SECONDS = 2 * 60 * 60;

/** Er kokken på kjøkkenet mens dette venter? */
const isShortWait = ({ secondsLeft, totalSeconds }: RunningWait): boolean =>
  (totalSeconds ?? secondsLeft ?? Infinity) <= LONGEST_WAIT_SECONDS;

const longestSeconds = ({ flow }: RecipeStep): number =>
  (flow?.activeMinutes.high ?? Infinity) * 60;

/**
 * Rådet mens noe venter, eller `undefined` når det ikke er noe å si: rekkefølgen er ikke kjent, ingen nedtelling går, eller
 * en av dem hører til noe kokken må stå ved. Bare nedtellinger kokken har startet, teller, for noen ventetider er
 * valgfrie. Foreslår høyst ett steg.
 */
export function waitAdvice(
  steps: readonly RecipeStep[],
  {
    nextStepId,
    doneStepIds,
    running,
  }: {
    nextStepId: string;
    /** Stegene kokken er ferdig med eller har gått forbi. Et steg som fortsatt teller ned, regnes ikke som ferdig. */
    doneStepIds: ReadonlySet<string>;
    /** Nedtellingene som ikke har ringt. */
    running: readonly RunningWait[];
  },
): WaitAdvice | undefined {
  if (stepFlowProblems(steps).length > 0) return undefined;
  const ordered = instructionSteps(steps);
  const byId = byStepId(ordered);
  const next = byId.get(nextStepId);
  const [first] = running;
  if (next === undefined || first === undefined) return undefined;
  if (!running.every(({ stepId }) => byId.get(stepId)?.flow?.unattended)) return undefined;

  // Den første som ringer, setter grensen, også når den hører til noe annet enn neste steg.
  const secondsFree = Math.min(...running.map(({ secondsLeft }) => secondsLeft ?? 0));
  const required = requiredSteps(next, byId);
  const blocking = running.filter(({ stepId }) => required.has(stepId));
  if (blocking.length === 0) {
    // Tiner laksen til i morgen, skal ikke ovnen settes på nå. Koker risen også, er kokken på kjøkkenet likevel.
    return running.some(isShortWait) && longestSeconds(next) <= secondsFree
      ? { kind: "continue", waitingFor: first.stepId }
      : undefined;
  }
  // Det som er ferdig sist, er det neste steg egentlig venter på.
  const wait = blocking.reduce((a, b) =>
    (b.secondsLeft ?? Infinity) > (a.secondsLeft ?? Infinity) ? b : a,
  );
  const waitingFor = wait.stepId;

  const counting = new Set(running.map(({ stepId }) => stepId));
  const isFinished = (id: string) => doneStepIds.has(id) && !counting.has(id);
  const hasTime = secondsFree > SHORTEST_WAIT_SECONDS && isShortWait(wait);
  const suggestion = ordered.find(
    (step) =>
      step.flow!.flexible &&
      !doneStepIds.has(step.id) &&
      !counting.has(step.id) &&
      // Også indirekte: kokken kan ha gått forbi et steg som selv venter på nedtellingen.
      [...requiredSteps(step, byId)].every(isFinished) &&
      longestSeconds(step) <= secondsFree * LONGEST_SHARE,
  );
  return { kind: "wait", waitingFor, ...(hasTime && suggestion ? { suggestion } : {}) };
}
