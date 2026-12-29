import type { Recipe } from "./recipe";
import {
  STEP_PHASES,
  stepKindPhaseRank,
  stepKindPhaseTitle,
  type RecipeStep,
  type StepKind,
} from "./recipeStep";

/**
 * Rene hjelpefunksjoner for admin-redigering av strukturerte steg (ADR 0152).
 *
 * Admin redigerer stegene direkte på oppskriftssiden: endre tekst, slette, legge til, dra mellom
 * fasene (Forberedelser/Tilbereding/Servering), sette timer og utstyr per steg. UI-et jobber med en
 * flat, ordnet liste av INSTRUKSJONSSTEG (uten «finn fram»-stegene, som beholdes urørt); disse
 * funksjonene holder `order`/`kind` konsistente med faseinndelingen og rydder opp interne referanser
 * (beholdere/avhengigheter) når steg fjernes. Alt er deterministisk og uten I/O.
 */

/** Standard steg-type når et steg legges til i / flyttes til en fase uten å ha en passende type. */
export const PHASE_DEFAULT_KIND: Readonly<Record<string, StepKind>> = {
  Forberedelser: "prep",
  Tilbereding: "cook",
  Servering: "serve",
};

/** Fasetitlene i kanonisk rekkefølge (fra domenets STEP_PHASES). */
export const PHASE_TITLES: readonly string[] = STEP_PHASES.map((phase) => phase.title);

/**
 * Steg-typen et steg skal ha i `phaseTitle`: typen beholdes når den kan stå der, ellers brukes fasens standardtype. En
 * forberedelse kan gjøres midt i tilberedingen (`groupStepsByPhase`), men bare når matlagingen alt er i gang. Flyttes den
 * til første plass i «Tilbereding», ville den ellers vært tilbake i «Forberedelser» neste gang.
 */
export function coerceKindForPhase(
  kind: StepKind,
  phaseTitle: string,
  isCookingStarted: boolean,
): StepKind {
  const own = stepKindPhaseTitle(kind);
  return own === phaseTitle ||
    (isCookingStarted && own === "Forberedelser" && phaseTitle === "Tilbereding")
    ? kind
    : (PHASE_DEFAULT_KIND[phaseTitle] ?? "note");
}

/** Er dette et «finn fram»-steg (egne seksjoner, redigeres ikke i steg-editoren)? */
export function isGatherStep(step: Pick<RecipeStep, "kind">): boolean {
  return step.kind === "gather_ingredients" || step.kind === "gather_equipment";
}

/** Stegene som sier hva man gjør, i rekkefølge og uten «finn fram»-stegene. */
export function instructionSteps(steps: readonly RecipeStep[]): RecipeStep[] {
  return steps.filter((step) => !isGatherStep(step)).sort((a, b) => a.order - b.order);
}

/**
 * Fremgangsmåten som ren tekst, for alle som ikke viser de veiledede stegene selv (#773). De veiledede stegene er
 * fasiten. Den eldre teksten rettes ikke når en ingrediens tas ut, og brukes bare når veiledede steg mangler.
 */
export function recipeInstructionTexts({
  structuredSteps = [],
  preparationSteps,
  cookingSteps,
  steps,
}: Pick<Recipe, "structuredSteps" | "preparationSteps" | "cookingSteps" | "steps">): string[] {
  const guided = instructionSteps(structuredSteps).map(({ text }) => text);
  const split = [...preparationSteps, ...cookingSteps];
  return [guided, split].find((texts) => texts.length > 0) ?? steps;
}

/**
 * Setter sammen et komplett, konsistent stegsett fra de urørte «finn fram»-stegene og de redigerte
 * instruksjonsstegene:
 *  1. «Finn fram»-stegene først (i sin egen rekkefølge), deretter instruksjonsstegene i fase-rekkefølge
 *     (Forberedelser → Tilbereding → Servering) med intern rekkefølge fra editoren.
 *  2. `order` reindekseres 0..n-1, så sekvensen alltid er gyldig og fri for hull/duplikater.
 *  3. Interne referanser ryddes: `dependsOn` til steg som ikke lenger finnes fjernes, og
 *     `usesContainerIds` beholdes kun når beholderen faktisk innføres i et TIDLIGERE steg
 *     (samme regel som `checkStepContainerConsistency`).
 */
export function assembleEditedSteps(
  gatherSteps: readonly RecipeStep[],
  instructionStepsInPhaseOrder: readonly RecipeStep[],
): RecipeStep[] {
  const combined = [...gatherSteps, ...instructionStepsInPhaseOrder];
  const knownIds = new Set(combined.map((step) => step.id));

  const introducedSoFar = new Set<string>();
  return combined.map((step, index) => {
    const usesContainerIds = step.usesContainerIds.filter((id) => introducedSoFar.has(id));
    for (const container of step.introducesContainers) introducedSoFar.add(container.id);
    return {
      ...step,
      order: index,
      dependsOn: step.dependsOn.filter((id) => id !== step.id && knownIds.has(id)),
      usesContainerIds,
    };
  });
}

/**
 * Deler instruksjonsstegene i faser UTEN å endre rekkefølgen: fasen går bare fremover. En forberedelse som står
 * midt i tilberedingen («hakk persillen mens suppen koker»), blir derfor stående der den gjøres.
 */
export function groupStepsByPhase(
  steps: readonly RecipeStep[],
): { title: string; steps: RecipeStep[] }[] {
  const groups = STEP_PHASES.map((phase) => ({ title: phase.title, steps: [] as RecipeStep[] }));
  let current = 0;
  for (const step of instructionSteps(steps)) {
    // Steg uten fase skal ikke forekomme her, men hører i så fall til tilberedingen, så ingenting mistes.
    current = Math.max(current, stepKindPhaseRank(step.kind) ?? 1);
    groups[current]!.steps.push(step);
  }
  return groups;
}

/**
 * Ny (deterministisk) id for et admin-opprettet steg. Prefikset gjør opphavet lesbart i data; suffikset
 * gis av kalleren (f.eks. en UUID), så funksjonen forblir ren.
 */
export function adminStepId(uniqueSuffix: string): string {
  return `step-admin-${uniqueSuffix}`;
}
