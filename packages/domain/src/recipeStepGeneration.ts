import { z } from "zod";
import { Confidence, LifecycleStatus } from "./common";
import { foodNamedContainers } from "./generatedSteps";
import { unclearTextAmounts } from "./practicalQuantity";
import { RecipeStep } from "./recipeStep";
import { isStatedDuration, timesAndTemperaturesNotIn } from "./timeAndTemperature";

/**
 * Et steg slik agenten skrev det. Kan `dependsOn` ikke leses, blir den et steg som ikke finnes. Da sier kontrollen av
 * rekkefølgen fra (`stepFlowProblems`), i stedet for at svaret avvises eller steget ser ut til ikke å vente på noe.
 */
const WrittenStep = RecipeStep.extend({
  dependsOn: RecipeStep.shape.dependsOn.catch(["ugyldig verdi"]),
});

/**
 * Konvolutten den veiledede steg-genereringen (guided-step-generation, ADR 0027/0064) produserer:
 * en ordnet liste strukturerte `RecipeStep` (ADR 0026) pluss agentens `confidence` og
 * livssyklus-forslag for selve kjøringen.
 *
 * `confidence` og `status` hører til KONVOLUTTEN (kjøringen), ikke det enkelte steget. Statusen er en
 * agent-vurdering – ikke kildefakta – og kan ALDRI være `published` direkte. Stegenes `order` skal
 * være 0-basert og fortløpende (en permutasjon av 0..n-1), slik at duplikater og hull fanges. Stegene må
 * bruke minst ett utstyr, for den samlede utstyrslisten bygges av dem. «Finn frem»-stegene legger koden til
 * (`completeGeneratedSteps`).
 */
export const RecipeStepGenerationResult = z
  .object({
    steps: z.array(WrittenStep).min(1),
    confidence: Confidence,
    status: LifecycleStatus.default("needs_review"),
  })
  .superRefine((result, ctx) => {
    if (result.status === "published") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["status"],
        message:
          "Veiledede steg er en agent-vurdering og kan ikke ha status 'published' (bruk 'needs_review').",
      });
    }
    const orders = [...result.steps.map((step) => step.order)].sort((a, b) => a - b);
    orders.forEach((order, index) => {
      if (order !== index) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["steps"],
          message: `Stegenes 'order' skal være 0-basert og fortløpende (forventet ${index}, fikk ${order}).`,
        });
      }
    });
    if (result.steps.every((step) => step.equipment.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["steps"],
        message:
          "Stegene må liste minst ett utstyr. Den samlede utstyrslisten bygges av `equipment` på stegene.",
      });
    }
  });
export type RecipeStepGenerationResult = z.infer<typeof RecipeStepGenerationResult>;

/**
 * Feilmeldinger for tider, nedtellinger og grader i stegene som oppskriften ikke oppgir. Med `recipeSteps`
 * (fremgangsmåten alene) kan teksten også oppgi summen av tidene der. En nedtelling kan ikke. Ren funksjon.
 */
export function inventedStepNumbers(
  steps: readonly Pick<RecipeStep, "id" | "text" | "timer" | "sensoryCue">[],
  recipeTexts: readonly string[],
  recipeSteps: readonly string[] = [],
): string[] {
  return steps.flatMap(({ id, text, timer, sensoryCue }) => [
    ...timesAndTemperaturesNotIn([text, sensoryCue ?? ""], recipeTexts, [recipeSteps]).map(
      (stated) => `Steg '${id}' oppgir «${stated}», men det står ikke i oppskriften.`,
    ),
    ...(timer && !isStatedDuration(timer.durationSeconds, recipeTexts)
      ? [
          `Steg '${id}' har en nedtelling på ${timer.durationSeconds} sekunder, men oppskriften oppgir ikke den tiden. Utelat "timer".`,
        ]
      : []),
  ]);
}

/** Feilmeldinger for steg som omtaler maten som en beholder («løkbollen») i stedet for det som er i den. */
export function stepsNamingContainers(
  steps: readonly Pick<RecipeStep, "id" | "text" | "sensoryCue">[],
  ingredientNames: readonly string[],
): string[] {
  return steps.flatMap(({ id, text, sensoryCue }) =>
    foodNamedContainers([text, sensoryCue ?? ""], ingredientNames).map(
      (container) =>
        `Steg '${id}' omtaler «${container}». Skriv hva som brukes («Tilsett løken»), ikke hva det ligger i. Trengs en beholder, holder «en liten bolle».`,
    ),
  );
}

/** Feilmeldinger når stegene ikke gjengir den ferdige teksten ordrett, i samme rekkefølge. */
function changedTexts(
  steps: readonly Pick<RecipeStep, "order" | "text">[],
  fixedTexts: readonly string[],
): string[] {
  if (steps.length !== fixedTexts.length) {
    return [
      `Teksten har ${fixedTexts.length} steg, men svaret har ${steps.length}. Ett steg per tekst.`,
    ];
  }
  const texts = [...steps].sort((a, b) => a.order - b.order).map(({ text }) => text.trim());
  return fixedTexts.flatMap((text, index) =>
    texts[index] === text.trim() ? [] : [`Steg ${index} skal ha teksten ordrett: «${text}»`],
  );
}

/**
 * Bygger et `RecipeStepGenerationResult`-skjema bundet til oppskriftens ANTALL ingredienslinjer: hver
 * `ingredientRefs[].recipeIngredientPosition` må peke på en gyldig linje (0..count-1), slik at et steg
 * aldri refererer en ingrediens som ikke finnes. Håndheves på validering, ikke bare i prompten (samme
 * mønster som `explanationSchemaFor`). Med `recipeTexts` (fremgangsmåten og notatene) må også tider,
 * nedtellinger og grader stå i oppskriften (#689). Med `ingredientNames` avvises tekst som viser til beholdere med
 * navn etter maten. Med `fixedTexts` er teksten ferdig skrevet, og hvert steg må gjengi den ordrett. Med `recipeSteps`
 * (fremgangsmåten alene) kan teksten oppgi summen av tidene der.
 */
export function recipeStepGenerationSchemaFor(
  recipeIngredientCount: number,
  recipeTexts?: readonly string[],
  ingredientNames?: readonly string[],
  fixedTexts?: readonly string[],
  recipeSteps?: readonly string[],
) {
  return RecipeStepGenerationResult.superRefine((result, ctx) => {
    for (const message of fixedTexts ? changedTexts(result.steps, fixedTexts) : []) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["steps"], message });
    }
    for (const message of ingredientNames
      ? stepsNamingContainers(result.steps, ingredientNames)
      : []) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["steps"], message });
    }
    // En tekst som alt er godkjent, rettes ikke her. Den fanges av testen over alle oppskriftene.
    for (const { id, text } of fixedTexts ? [] : result.steps) {
      for (const amount of unclearTextAmounts(text)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["steps"],
          message: `Steg '${id}' har tallet «${amount}», og det er uklart om det skal følge antall porsjoner. Skriv en mengde med enhet rett etter verbet («hell i 1,5 liter vann»), en størrelse med det den gjelder («en form på 2 liter»), eller sløyf tallet. Står «på» eller «over» foran en mengde, kan den leses som en størrelse.`,
        });
      }
    }
    if (recipeTexts !== undefined) {
      for (const message of inventedStepNumbers(result.steps, recipeTexts, recipeSteps)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["steps"], message });
      }
    }
    for (const step of result.steps) {
      for (const ref of step.ingredientRefs) {
        if (ref.recipeIngredientPosition >= recipeIngredientCount) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["steps"],
            message: `Steg '${step.id}' refererer ingredienslinje ${ref.recipeIngredientPosition}, men oppskriften har bare ${recipeIngredientCount} linjer (gyldig: 0..${recipeIngredientCount - 1}).`,
          });
        }
      }
    }
  });
}
