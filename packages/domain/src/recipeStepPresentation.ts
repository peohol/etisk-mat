import {
  equipmentHeadPhrase,
  equipmentTypeOf,
  isEquipmentMentioned,
  isEquipmentNameInText,
} from "./equipment";
import { isSameEquipment } from "./equipmentCategory";
import type { RecipeStep } from "./recipeStep";
import { groupStepsByPhase, instructionSteps } from "./recipeStepEditing";
import { isRedundantSensoryCue } from "./sensoryCue";

/**
 * Hva leseren ser av et steg. Det strukturerte steget (`RecipeStep`) har alt systemet trenger: utstyr, beholdere,
 * avhengigheter og ferdighetstegn. Her velges bare det som hjelper den som lager maten, likt på oppskriftssiden og
 * i matlagingsmodusen. Rene funksjoner, så eldre oppskrifter blir ryddigere uten å skrives på nytt.
 */
export interface PresentedStep {
  step: RecipeStep;
  /** Utstyr det er nyttig å se akkurat her. Resten står i den samlede oversikten. */
  equipment: string[];
  /** Tegn på at det er klart, bare når det sier noe mer enn instruksen. */
  cue?: string;
}

/** Egenskaper som avgjør om utstyret kan brukes, så de må ses selv om typen er vanlig. */
const DECISIVE_PROPERTY =
  /\d+(?:[.,]\d+)?\s*(?:cm|liter|l|dl)(?!\p{L})|(?<!\p{L})(?:ovnsfast|ildfast|slippbelagt)/iu;

/**
 * Er utstyret verdt å nevne under steget? Vanlig redskap følger av handlingen, og det som står i teksten, trenger
 * ikke gjentas. En bestemt størrelse eller egenskap vises hvis teksten ikke nevner den.
 */
function isWorthShowing(name: string, text: string): boolean {
  const property = DECISIVE_PROPERTY.exec(name)?.[0];
  if (property !== undefined && !text.toLowerCase().includes(property.toLowerCase())) return true;
  if (text.toLowerCase().includes(equipmentHeadPhrase(name))) return false;
  const type = equipmentTypeOf(name)?.entry;
  if (type === undefined) return !isEquipmentNameInText(name, text);
  return (
    type.everyday !== true &&
    !isEquipmentMentioned(type, text) &&
    type.impliedByActions?.test(text) !== true
  );
}

/** Instruksjonsstegene i rekkefølge, med det som skal vises sammen med teksten. */
export function presentSteps(steps: readonly RecipeStep[]): PresentedStep[] {
  // Beholderne er systemets kobling mellom stegene. Har en av dem betydning for kokken, står den i teksten.
  const used = steps.flatMap((step) => step.introducesContainers.map(({ label }) => label));
  return instructionSteps(steps).map((step) => {
    const equipment = step.equipment.filter(
      (name) =>
        isWorthShowing(name, step.text) && !used.some((earlier) => isSameEquipment(earlier, name)),
    );
    used.push(...step.equipment);
    const cue =
      step.sensoryCue !== undefined && !isRedundantSensoryCue(step.sensoryCue, step.text)
        ? step.sensoryCue
        : undefined;
    return { step, equipment, ...(cue !== undefined ? { cue } : {}) };
  });
}

/**
 * Alle stegene, også «finn frem», med bare det utstyret og det ferdighetstegnet som skal vises. Til
 * matlagingsmodusen, som går gjennom stegene ett for ett.
 */
export function withPresentedDetails(steps: readonly RecipeStep[]): RecipeStep[] {
  const byId = new Map(presentSteps(steps).map((presented) => [presented.step.id, presented]));
  return steps.map((step) => {
    const presented = byId.get(step.id);
    return presented
      ? { ...step, equipment: presented.equipment, sensoryCue: presented.cue }
      : step;
  });
}

/** Så mange forberedelser må samles før de får sin egen del. Færre hører naturlig til i tilberedingen. */
const MIN_PREPARATION_STEPS = 3;

/** Hvor mange av de første stegene som er forberedelser med egen del, eller 0 når de hører til tilberedingen. */
function separatePreparationCount(steps: readonly RecipeStep[]): number {
  const [preparation] = groupStepsByPhase(steps);
  const count = preparation?.steps.length ?? 0;
  return count >= MIN_PREPARATION_STEPS && count < instructionSteps(steps).length ? count : 0;
}

export interface StepSection {
  title: string;
  steps: PresentedStep[];
}

/**
 * Delene fremgangsmåten vises i. Vanligvis én: «Tilbereding». «Forberedelser» får egen del bare når flere ting
 * faktisk skal gjøres klart før matlagingen begynner. Stegene beholder alltid rekkefølgen sin.
 */
export function stepSections(steps: readonly RecipeStep[]): StepSection[] {
  const presented = presentSteps(steps);
  const split = separatePreparationCount(steps);
  return [
    { title: "Forberedelser", steps: presented.slice(0, split) },
    { title: "Tilbereding", steps: presented.slice(split) },
  ].filter((section) => section.steps.length > 0);
}

/** Plassene forberedelsene har i steglista: fra og med `start`, til (ikke med) `end`. */
export interface PreparationSpan {
  start: number;
  end: number;
}

/**
 * Hvor forberedelsene står når stegene vises ett for ett, så de kan skjules samlet. Samme del som `stepSections` viser.
 * Mangler når oppskriften ikke har en egen del, eller når stegene ikke står samlet i lista.
 */
export function preparationSpan(steps: readonly RecipeStep[]): PreparationSpan | undefined {
  const count = separatePreparationCount(steps);
  if (count === 0) return undefined;
  const preparation = instructionSteps(steps).slice(0, count);
  const start = steps.findIndex(({ id }) => id === preparation[0]!.id);
  return preparation.every(({ id }, offset) => steps[start + offset]?.id === id)
    ? { start, end: start + count }
    : undefined;
}
