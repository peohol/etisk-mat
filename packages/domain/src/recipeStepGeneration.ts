import { z } from "zod";
import { Confidence, LifecycleStatus } from "./common";
import { RecipeStep } from "./recipeStep";
import { isStatedDuration, timesAndTemperaturesNotIn } from "./timeAndTemperature";

/**
 * Konvolutten den veiledede steg-genereringen (guided-step-generation, ADR 0027/0064) produserer:
 * en ordnet liste strukturerte `RecipeStep` (ADR 0026) pluss agentens `confidence` og
 * livssyklus-forslag for selve kjøringen.
 *
 * `confidence` og `status` hører til KONVOLUTTEN (kjøringen), ikke det enkelte steget. Statusen er en
 * agent-vurdering – ikke kildefakta – og kan ALDRI være `published` direkte. Stegenes `order` skal
 * være 0-basert og fortløpende (en permutasjon av 0..n-1), slik at duplikater og hull fanges. Det MÅ
 * finnes minst ett `gather_equipment`-steg: en komplett utstyrsliste er hele poenget med steget
 * (beholder-regel R8, ADR 0052).
 */
export const RecipeStepGenerationResult = z
  .object({
    steps: z.array(RecipeStep).min(1),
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
    if (!result.steps.some((step) => step.kind === "gather_equipment")) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["steps"],
        message:
          "Mangler et 'gather_equipment'-steg (en komplett utstyrsliste er påkrevd, R8/ADR 0052).",
      });
    }
    // Et gather_equipment-steg uten faktisk utstyr (RecipeStep.equipment defaulter til []) ville
    // gitt en TOM utstyrsliste på retten – stikk i strid med hele hensikten (R8). Krev derfor at
    // unionen av utstyr over alle steg (det `deriveRecipeEquipment` skriver på `recipe.equipment`)
    // er ikke-tom. (Codex P2, PR #158.)
    if (result.steps.every((step) => step.equipment.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["steps"],
        message:
          "Stegene må liste minst ett utstyr (en tom utstyrsliste er ikke en komplett liste, R8/ADR 0052).",
      });
    }
  });
export type RecipeStepGenerationResult = z.infer<typeof RecipeStepGenerationResult>;

/** Feilmeldinger for tider, nedtellinger og grader i stegene som oppskriften ikke oppgir. Ren funksjon. */
export function inventedStepNumbers(
  steps: readonly Pick<RecipeStep, "id" | "text" | "timer" | "sensoryCue">[],
  recipeTexts: readonly string[],
): string[] {
  return steps.flatMap(({ id, text, timer, sensoryCue }) => [
    ...timesAndTemperaturesNotIn([text, sensoryCue ?? ""], recipeTexts).map(
      (stated) => `Steg '${id}' oppgir «${stated}», men det står ikke i oppskriften.`,
    ),
    ...(timer && !isStatedDuration(timer.durationSeconds, recipeTexts)
      ? [
          `Steg '${id}' har en nedtelling på ${timer.durationSeconds} sekunder, men oppskriften oppgir ikke den tiden. Utelat "timer".`,
        ]
      : []),
  ]);
}

/**
 * Bygger et `RecipeStepGenerationResult`-skjema bundet til oppskriftens ANTALL ingredienslinjer: hver
 * `ingredientRefs[].recipeIngredientPosition` må peke på en gyldig linje (0..count-1), slik at et steg
 * aldri refererer en ingrediens som ikke finnes. Håndheves på validering, ikke bare i prompten (samme
 * mønster som `explanationSchemaFor`). Med `recipeTexts` (fremgangsmåten og notatene) må også tider,
 * nedtellinger og grader stå i oppskriften (#689).
 */
export function recipeStepGenerationSchemaFor(
  recipeIngredientCount: number,
  recipeTexts?: readonly string[],
) {
  return RecipeStepGenerationResult.superRefine((result, ctx) => {
    if (recipeTexts !== undefined) {
      for (const message of inventedStepNumbers(result.steps, recipeTexts)) {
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
