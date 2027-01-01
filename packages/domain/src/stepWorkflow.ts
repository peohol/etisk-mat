import { statedDurations } from "./timeAndTemperature";
import type { RecipeIngredient } from "./recipe";
import type { RecipeStep } from "./recipeStep";
import { instructionSteps } from "./recipeStepEditing";

/**
 * Steder i fremgangsmåten der arbeidsflyten kan være tungvint (ADR 20261231-h4rj). Koden finner
 * bare mønstrene; om noe er galt, er redaksjonelt skjønn. Merkene stopper derfor aldri en oppskrift. De vises for den
 * uavhengige kontrollen, og i `pnpm pipeline outdated-steps`, så ingen må lete etter dem. Rene funksjoner.
 */

/** En ingredienslinje slik merkene omtaler den. */
export interface WorkflowLine extends Partial<Pick<RecipeIngredient, "form" | "condition">> {
  name: string;
}

const HEATING: ReadonlySet<RecipeStep["kind"]> = new Set(["cook", "bake"]);
const WAITING: ReadonlySet<RecipeStep["kind"]> = new Set(["wait", "rest"]);
/** Så lenge må noe passe seg selv før det er god tid til å klargjøre noe annet. */
const CALM_MINUTES = 15;

const PREPARATION =
  /(?<!\p{L})(?:(?:fin|grov)?hakk|skjær|skrell|riv|strimle|rens|skyll|åpne|(?:mål|vei) opp|hell (?:av væsken|væsken av)|del [^.,]{2,40}? i (?:to|tre|fire|\p{L}*(?:biter|båter|buketter|skiver|terninger|staver)))(?!\p{L})/iu;
/** Teksten sier hvor maten legges, eller at den holdes for seg. */
const KEPT_SOMEWHERE =
  /(?<!\p{L})(?:i|på)\s+(?:en|ei|et|hver sin|hvert sitt|den|det)\s+(?:\p{L}+\s+){0,3}?\p{L}*(?:boll|skål|fat|form|gryt|kjele|pann|tallerk|beger|dørslag|blender|boks|brett|fjøl|saktekoker|foodprosessor)|(?<!\p{L})(?:for seg|atskilt|adskilt)(?!\p{L})/iu;
/** Viser til noe et tidligere steg etterlot. */
const LEFT_BY_EARLIER =
  /(?<!\p{L})(?:(?:den|det|de)\s+samme\s+\p{L}+|resten\s+av\s+\p{L}*(?:blanding|saus|røre|deig|lake|olje|smør)\p{L}*)/iu;
const MEANWHILE = /(?<!\p{L})(?:imens|samtidig)(?!\p{L})/iu;

/** Former noen må lage hjemme, og ordet et steg bruker om det. */
const HOME_MADE_FORMS: readonly [RegExp, RegExp][] = [
  [/(?<!\p{L})revet/iu, /(?<!\p{L})riv/iu],
  [/hakket/iu, /hakk/iu],
];

const sentences = (text: string): string[] =>
  text.split(/(?<=[.!?])\s+/u).filter((sentence) => sentence.trim().length > 0);

const list = (names: readonly string[]): string =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} og ${names.at(-1)}`;

/** Passer maten seg selv etter steget, så det er god tid til noe annet? Er tilsynet vurdert, gjelder den vurderingen. */
function isCalm(step: RecipeStep | undefined): boolean {
  if (step === undefined || step.flow?.unattended === false) return false;
  const longest = Math.max(0, ...statedDurations(step.text).map(({ low }) => low));
  return (
    WAITING.has(step.kind) ||
    Math.max(longest, (step.timer?.durationSeconds ?? 0) / 60) >= CALM_MINUTES
  );
}

/** Merkene i en fremgangsmåte, i rekkefølge. Stegene telles slik leseren ser dem, fra 1. */
export function workflowSignals(
  steps: readonly RecipeStep[],
  lines: readonly WorkflowLine[],
): string[] {
  const ordered = instructionSteps(steps);
  const heating = ordered.flatMap(({ kind }, index) => (HEATING.has(kind) ? [index] : []));
  const [firstHeating = Infinity] = heating;
  const lastHeating = heating.at(-1) ?? -1;
  const positions = (step: RecipeStep) =>
    new Set(step.ingredientRefs.map((ref) => ref.recipeIngredientPosition));

  const signals = ordered.flatMap((step, index) => {
    const found: string[] = [];
    const isPreparing = PREPARATION.test(step.text);

    if (isPreparing && !HEATING.has(step.kind) && !KEPT_SOMEWHERE.test(step.text)) {
      const usedIn = new Map<number, string[]>();
      for (const position of positions(step)) {
        const next = ordered.findIndex((later, i) => i > index && positions(later).has(position));
        const name = lines[position]?.name;
        if (next !== -1 && name) usedIn.set(next, [...(usedIn.get(next) ?? []), name]);
      }
      if (usedIn.size > 1) {
        const uses = [...usedIn].sort(([a], [b]) => a - b);
        found.push(
          `Steg ${index + 1} klargjør ting som brukes til ulik tid, uten å si hvor de legges: ` +
            `${uses.map(([next, names]) => `${list(names)} i steg ${next + 1}`).join("; ")}.`,
        );
      }
    }

    const isDuringHeating = index > firstHeating && index <= lastHeating;
    if (isPreparing && isDuringHeating && (HEATING.has(step.kind) || !isCalm(ordered[index - 1]))) {
      found.push(
        `Steg ${index + 1} har klargjøring etter at varmebehandlingen er i gang: «${PREPARATION.exec(step.text)![0]}».`,
      );
    }

    const all = sentences(step.text);
    const extra = all.length > 1 && all.find((sentence) => MEANWHILE.test(sentence));
    if (extra) found.push(`Steg ${index + 1} starter noe nytt inne i et annet steg: «${extra}»`);
    const earlier = LEFT_BY_EARLIER.exec(step.text);
    if (earlier && step.flow && step.dependsOn.length === 0) {
      found.push(`Steg ${index + 1} bruker «${earlier[0]}», men venter ikke på noe steg.`);
    }
    return found;
  });

  const unprocessed = lines.flatMap(({ name, form, condition }, position) =>
    HOME_MADE_FORMS.some(
      ([inList, inStep]) =>
        inList.test(form ?? "") &&
        !/hermeti|frossen|frys/iu.test(condition ?? "") &&
        !ordered.some((step) => positions(step).has(position) && inStep.test(step.text)),
    )
      ? [`${name} skal være ${form}, men ingen steg gjør det.`]
      : [],
  );
  return ordered.length === 0 ? [] : [...signals, ...unprocessed];
}
