import { foldForNameMatch, ingredientNamePattern } from "./common";
import { STEP_PHASES, stepKindPhaseTitle, type RecipeStep, type StepKind } from "./recipeStep";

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
 * Steg-typen et steg skal ha etter flytting til `phaseTitle`: typen beholdes når den allerede hører
 * til fasen (f.eks. `bake` forblir `bake` innen Tilbereding), ellers brukes fasens standardtype – slik
 * at faseinndelingen i visningen alltid stemmer med der admin slapp steget.
 */
export function coerceKindForPhase(kind: StepKind, phaseTitle: string): StepKind {
  if (stepKindPhaseTitle(kind) === phaseTitle) return kind;
  return PHASE_DEFAULT_KIND[phaseTitle] ?? "note";
}

/** Er dette et «finn fram»-steg (egne seksjoner, redigeres ikke i steg-editoren)? */
export function isGatherStep(step: Pick<RecipeStep, "kind">): boolean {
  return step.kind === "gather_ingredients" || step.kind === "gather_equipment";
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
 * Flytter ingrediensene (og mengdene de viser) til steget som nevner dem, etter at redaktøren har endret
 * stegtekstene. Editoren endrer bare teksten, så en ingrediens flyttet fra ett steg til et annet ville ellers
 * vist mengden på det gamle steget. Tekstene endres aldri.
 *
 * Bare sikre tilfeller rettes: ingrediensen er koblet til høyst ett steg, det steget nevner den ikke, og et
 * annet gjør det. Da flyttes koblingen til det første steget som nevner den. Passer navnet også på en annen
 * linje («paprika» og «rød paprika»), røres den ikke. «Finn frem»-stegene lister alt og teller ikke.
 */
export function alignStepIngredientRefs(
  steps: readonly RecipeStep[],
  lineNames: readonly (string | undefined)[],
): RecipeStep[] {
  const instructions = steps
    .filter((step) => !isGatherStep(step))
    .sort((a, b) => a.order - b.order)
    .map((step) => ({ step, text: foldForNameMatch(step.text) }));
  const refsById = new Map(steps.map((step) => [step.id, step.ingredientRefs]));

  lineNames.forEach((name, position) => {
    const pattern = name === undefined ? undefined : ingredientNamePattern(name);
    if (!pattern) return;
    const isAmbiguous = lineNames.some(
      (other, index) =>
        index !== position && other !== undefined && pattern.test(foldForNameMatch(other)),
    );
    const target = instructions.find(({ text }) => pattern.test(text))?.step;
    if (isAmbiguous || !target) return;
    const linked = instructions.filter(({ step }) =>
      step.ingredientRefs.some((ref) => ref.recipeIngredientPosition === position),
    );
    if (linked.length > 1 || linked.some(({ text }) => pattern.test(text))) return;
    const isThisLine = (ref: RecipeStep["ingredientRefs"][number]) =>
      ref.recipeIngredientPosition === position;
    const source = linked[0]?.step;
    const moved = source?.ingredientRefs.filter(isThisLine) ?? [
      { recipeIngredientPosition: position },
    ];
    if (source) {
      refsById.set(
        source.id,
        refsById.get(source.id)!.filter((ref) => !isThisLine(ref)),
      );
    }
    refsById.set(target.id, [...refsById.get(target.id)!, ...moved]);
  });
  return steps.map((step) => ({ ...step, ingredientRefs: refsById.get(step.id)! }));
}

/**
 * Grupperer instruksjonsstegene per fasetittel (kanonisk faserekkefølge, stigende `order` innen fasen).
 * Steg uten fase (skal ikke forekomme for instruksjonssteg) legges i Tilbereding, så ingenting mistes.
 */
export function groupStepsByPhase(
  steps: readonly RecipeStep[],
): { title: string; steps: RecipeStep[] }[] {
  const ordered = steps
    .filter((step) => !isGatherStep(step))
    .slice()
    .sort((a, b) => a.order - b.order);
  return STEP_PHASES.map((phase) => ({
    title: phase.title,
    steps: ordered.filter(
      (step) =>
        (stepKindPhaseTitle(step.kind) ?? "Tilbereding") === phase.title ||
        (stepKindPhaseTitle(step.kind) === undefined && phase.title === "Tilbereding"),
    ),
  }));
}

/**
 * Ny (deterministisk) id for et admin-opprettet steg. Prefikset gjør opphavet lesbart i data; suffikset
 * gis av kalleren (f.eks. en UUID), så funksjonen forblir ren.
 */
export function adminStepId(uniqueSuffix: string): string {
  return `step-admin-${uniqueSuffix}`;
}
