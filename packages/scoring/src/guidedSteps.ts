import { quantityText, RecipeStep } from "@etisk-mat/domain";
import type { Ingredient, Recipe, StepKind } from "@etisk-mat/domain";

/**
 * Deterministisk «steg-bygger» for den veiledede matlagingsmodusen (matlagingsmodus fase 2).
 *
 * Gjør en oppskrift om til STRUKTURERTE `RecipeStep` (ADR 0026) uten KI/nettverk, i opptil fire
 * seksjoner (repo-eiers visjon, jf. `docs/product/guided-cooking-mode.md`):
 *   1. Ingredienser – ett `gather_ingredients`-steg som lister alle ingrediensene.
 *   2. Utstyr – ett `gather_equipment`-steg fra `recipe.equipment` (utelates hvis tomt).
 *   3. Forberedelser – ett steg per linje i `recipe.preparationSteps` (mise en place).
 *   4. Tilbereding – ett steg per linje i `recipe.cookingSteps`.
 * Hvert instruksjonssteg får heuristisk steg-type og automatisk gjenkjente timere («3 minutter» → timer).
 *
 * Bakoverkompatibelt: har oppskriften ikke strukturert `preparationSteps`/`cookingSteps`, faller vi
 * tilbake til den flate, kanoniske `recipe.steps`-lista (én seksjon med instruksjoner).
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
  // Linjer med uspesifisert mengde (ADR 0054) vises uten mengde og refereres uten mengdefelter.
  const ingredientParts = recipe.ingredients.map((line, position) => {
    const name = ingredientsById.get(line.ingredientId)?.canonicalName ?? line.ingredientId;
    const noteText = line.note ? ` (${line.note})` : "";
    const quantity =
      line.displayQuantity !== undefined && line.displayUnit !== undefined
        ? quantityText(line.displayQuantity, line.displayQuantityMin)
        : undefined;
    // Telt delenhet (ADR 0099): vis/les «2 fedd» i stedet for «2 stk» – også i opplesingen, som
    // leser dette steget sin tekst.
    const unitLabel = line.countedUnit ?? line.displayUnit;
    return {
      position,
      label: quantity ? `${quantity} ${unitLabel} ${name}${noteText}` : `${name}${noteText}`,
      ref: {
        recipeIngredientPosition: position,
        ...(quantity
          ? { displayQuantity: line.displayQuantity, displayUnit: line.displayUnit }
          : {}),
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

  // 2) Utstyr: finn frem utstyret før vi begynner (utelates hvis oppskriften ikke lister noe).
  if (recipe.equipment.length > 0) {
    rawSteps.push({
      id: `${recipe.id}-step-${order}`,
      order,
      kind: "gather_equipment" satisfies StepKind,
      text: `Finn frem utstyr: ${recipe.equipment.join(", ")}.`,
      equipment: [...recipe.equipment],
    });
    order += 1;
  }

  // 3+4) Instruksjoner: bruk strukturerte forberedelser + tilbereding når de finnes, ellers den
  // flate `steps`-lista (bakoverkompatibelt). Forberedelser kommer alltid før tilbereding. Hver
  // seksjon bærer en `fallbackKind`: når tekst-heuristikken ikke finner en spesifikk type («note»),
  // arver steget seksjonens fase (forberedelse → `prep`, tilbereding → `cook`), slik at en
  // fase-gruppert visning (ADR 0104) ikke feilplasserer et forberedelsessteg under Tilbereding.
  const hasStructuredInstructions =
    recipe.preparationSteps.length > 0 || recipe.cookingSteps.length > 0;
  const instructionGroups: { lines: readonly string[]; fallbackKind: StepKind }[] =
    hasStructuredInstructions
      ? [
          { lines: recipe.preparationSteps, fallbackKind: "prep" },
          { lines: recipe.cookingSteps, fallbackKind: "cook" },
        ]
      : [{ lines: recipe.steps, fallbackKind: "note" }];

  for (const group of instructionGroups) {
    for (const text of group.lines) {
      const timer = detectTimer(text);
      const detected = detectKind(text);
      rawSteps.push({
        id: `${recipe.id}-step-${order}`,
        order,
        kind: detected === "note" ? group.fallbackKind : detected,
        text,
        ...(timer ? { timer } : {}),
      });
      order += 1;
    }
  }

  return rawSteps.map((step) => RecipeStep.parse(step));
}

/** Gjenkjenner en varighet i minutter/timer fra fritekst og lager en timer med kort etikett. */
function detectTimer(text: string): { durationSeconds: number; label: string } | undefined {
  const minutes = matchDuration(text, "minutter|minutt|min");
  if (minutes !== undefined) {
    return { durationSeconds: Math.round(minutes * 60), label: shortLabel(text) };
  }
  const hours = matchDuration(text, "timer|time");
  if (hours !== undefined) {
    return { durationSeconds: Math.round(hours * 3600), label: shortLabel(text) };
  }
  return undefined;
}

/**
 * Finner et (evt. desimal-) tall foran en enhet. Negativt lookbehind `(?<![\d.,])` hindrer at
 * brøkhalen i f.eks. «1,5 time» matches som et frittstående «5 time» (5 timer i stedet for 90 min).
 * Godtar både komma og punktum som desimaltegn (norsk «1,5» og «1.5»).
 */
function matchDuration(text: string, unitAlternation: string): number | undefined {
  const match = text.match(
    new RegExp(`(?<![\\d.,])(\\d+(?:[.,]\\d+)?)\\s*(?:${unitAlternation})\\b`, "i"),
  )?.[1];
  if (match === undefined) return undefined;
  const value = Number.parseFloat(match.replace(",", "."));
  return Number.isFinite(value) && value > 0 ? value : undefined;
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
