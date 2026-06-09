import { RecipeStep } from "@etisk-mat/domain";
import type { Ingredient, Recipe, StepKind } from "@etisk-mat/domain";

/**
 * Deterministisk «steg-bygger» for den veiledede matlagingsmodusen (matlagingsmodus fase 2).
 *
 * Gjør en oppskrift om til STRUKTURERTE `RecipeStep` (ADR 0026) uten KI/nettverk: et mise en
 * place-steg som lister alle ingrediensene, deretter ett steg per fritekst-linje i `recipe.steps`,
 * med heuristisk steg-type og automatisk gjenkjente timere («3 minutter» → timer).
 *
 * Dette er en FORELØPIG, deterministisk baseline. En senere KI-agent (egen fase, krever tilkobling til
 * modellleverandør) kan forfine stegene – f.eks. koble ingredienser per steg, utlede utstyr og gruppere
 * mise en place smartere. Funksjonen er ren og testbar; den endrer ikke `recipe`.
 */

export interface BuildGuidedStepsInput {
  recipe: Recipe;
  /** Oppslag fra ingrediens-id til full ingrediens, for å vise navn i mise en place-steget. */
  ingredientsById: ReadonlyMap<string, Ingredient>;
}

/** Bygger strukturerte, validerte steg fra en oppskrift. Kaster bare hvis et steg ikke validerer. */
export function buildGuidedSteps(input: BuildGuidedStepsInput): RecipeStep[] {
  const { recipe, ingredientsById } = input;
  const rawSteps: unknown[] = [];
  let order = 0;

  // 1) Mise en place: finn frem alle ingrediensene (med mengde og navn).
  const ingredientParts = recipe.ingredients.map((line, position) => {
    const name = ingredientsById.get(line.ingredientId)?.canonicalName ?? line.ingredientId;
    const noteText = line.note ? ` (${line.note})` : "";
    return {
      position,
      label: `${line.displayQuantity} ${line.displayUnit} ${name}${noteText}`,
      ref: {
        recipeIngredientPosition: position,
        displayQuantity: line.displayQuantity,
        displayUnit: line.displayUnit,
        ...(line.note ? { note: line.note } : {}),
      },
    };
  });

  if (ingredientParts.length > 0) {
    rawSteps.push({
      id: `${recipe.id}-step-${order}`,
      order,
      kind: "gather_ingredients" satisfies StepKind,
      text: `Finn frem følgende: ${ingredientParts.map((part) => part.label).join(", ")}.`,
      ingredientRefs: ingredientParts.map((part) => part.ref),
    });
    order += 1;
  }

  // 2) Ett steg per fremgangsmåte-linje, med heuristisk type og evt. timer.
  for (const text of recipe.steps) {
    const timer = detectTimer(text);
    rawSteps.push({
      id: `${recipe.id}-step-${order}`,
      order,
      kind: detectKind(text),
      text,
      ...(timer ? { timer } : {}),
    });
    order += 1;
  }

  return rawSteps.map((step) => RecipeStep.parse(step));
}

/** Gjenkjenner en varighet i minutter/timer fra fritekst og lager en timer med kort etikett. */
function detectTimer(text: string): { durationSeconds: number; label: string } | undefined {
  const minutes = text.match(/(\d+)(?:\s*[–-]\s*\d+)?\s*(?:minutter|minutt|min)\b/i)?.[1];
  if (minutes !== undefined) {
    const value = Number.parseInt(minutes, 10);
    if (value > 0) return { durationSeconds: value * 60, label: shortLabel(text) };
  }
  const hours = text.match(/(\d+)(?:\s*[–-]\s*\d+)?\s*(?:timer|time)\b/i)?.[1];
  if (hours !== undefined) {
    const value = Number.parseInt(hours, 10);
    if (value > 0) return { durationSeconds: value * 3600, label: shortLabel(text) };
  }
  return undefined;
}

/** Kort, énlinjes etikett (maks ~40 tegn) til timer-stripa. */
function shortLabel(text: string): string {
  const trimmed = text.trim().replace(/\s+/g, " ");
  if (trimmed.length <= 40) return trimmed.replace(/\.$/, "");
  return `${trimmed.slice(0, 39).trimEnd()}…`;
}

/** Heuristisk steg-type fra norske nøkkelord. Rekkefølgen avgjør prioritet ved flere treff. */
function detectKind(text: string): StepKind {
  const t = text.toLowerCase();
  if (/forvarm|sett ovnen på|varm ovnen/.test(t)) return "preheat";
  if (/\bovn|grader|°c|gratiner/.test(t)) return "bake";
  if (/mål opp|vei opp|veie? /.test(t)) return "measure";
  if (/hakk|kutt|skjær|skrell|\briv\b|del opp|terning|finhakk/.test(t)) return "prep";
  if (/stek|surr|brun|fres/.test(t)) return "cook";
  if (/\bkok|småkok|trekk|sammen?kok/.test(t)) return "cook";
  if (/hvile|la stå|sett til side|avkjøl/.test(t)) return "rest";
  if (/server|anrett|pynt/.test(t)) return "serve";
  if (/visp|bland|rør|tilsett|ha i|hell|vend inn/.test(t)) return "combine";
  return "note";
}
