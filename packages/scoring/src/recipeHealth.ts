import { Score, type EvidenceItem, type Ingredient, type Recipe, type ScoreExplanation } from "@etisk-mat/domain";
import { FORMULA_VERSIONS } from "./versions";
import { healthScore } from "./health";
import {
  estimateServingMassGrams,
  resolveIngredientMassGrams,
  type MassResolutionReason,
} from "./mass";

/**
 * Massevektet oppskriftsaggregering av `health@0.2.0` (`health-recipe@0.2.0`).
 *
 * VIKTIG: FORELØPIG og HEURISTISK – ikke en validert helseskår. Skåren kombinerer ingrediensenes
 * `health@0.2.0` (per 100 g) vektet etter masse fra masselaget (`mass.ts`), og lagrer ingenting.
 * Massevektingen er uendret fra 0.1.0; det er ingrediensformelen som fikk flere variabler.
 *
 * Delvis dekning: hvis en linje mangler ingrediensdata eller tetthet, kastes ingenting. Skåren
 * beregnes fra de linjene som KAN beregnes; de uløste listes i forklaringen og senker confidence.
 * Hvis INGEN linjer kan beregnes, returneres en baseline-skår (50) med confidence 0 (bevisst valg
 * for et enklere API – tydelig forklart i `caveats`).
 *
 * Basis: `per_100g` – verdien er et massevektet snitt av ingrediensenes per-100g-helseskår, altså
 * en intensiv «per 100 g av oppskriftens samlede masse»-verdi (ikke en ekstensiv total).
 *
 * Per-porsjon: forklaringen inkluderer per-porsjon-massekontekst (total beregnet masse, estimert
 * porsjonsmasse = total / `servings`, og massedekning) som CAVEATS via `estimateServingMassGrams`.
 * Dette er forklarende metadata, IKKE skårbasisen – selve verdien er fortsatt per 100 g.
 */

const RECIPE_BASELINE = 50;
const SCORE_FLOOR = 1;
const SCORE_CEIL = 100;

/** Viser at skåren bygger på health@0.2.0 + masselaget. */
const HEALTH_RECIPE_DATA_VERSION = "health@0.2.0+mass@0.1.0";

export interface RecipeHealthScoreInput {
  recipe: Recipe;
  /** Ingrediensdata for linjenes `ingredientId` (for tetthet + næringsskår). */
  ingredientsById: ReadonlyMap<string, Ingredient>;
  /** EvidenceItem per `ingredientId` (næringstall som mater `health@0.1.0`). */
  evidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>;
}

export interface RecipeHealthScoreOptions {
  /** Default er faktisk tidspunkt; tester/eksempler kan sende et fast tidsstempel. */
  computedAt?: string;
}

interface ResolvedContribution {
  ingredientId: string;
  name: string;
  grams: number;
  value: number;
  confidence: number;
  evidenceIds: string[];
}

interface UnresolvedLine {
  ingredientId: string;
  reason: MassResolutionReason;
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

/**
 * Beregner `health-recipe@0.1.0` for en oppskrift. Returnerer alltid en validert `Score`
 * (kaster ikke ved delvis/ingen dekning – da blir confidence lav og forklaringen tydelig).
 */
export function recipeHealthScore(
  input: RecipeHealthScoreInput,
  options: RecipeHealthScoreOptions = {},
): Score {
  const { recipe, ingredientsById, evidenceByIngredientId } = input;

  const resolved: ResolvedContribution[] = [];
  const unresolved: UnresolvedLine[] = [];
  let anyExampleData = recipe.isExampleData;

  for (const line of recipe.ingredients) {
    const ingredient = ingredientsById.get(line.ingredientId);
    if (ingredient === undefined) {
      unresolved.push({ ingredientId: line.ingredientId, reason: "missing_ingredient" });
      continue;
    }
    anyExampleData = anyExampleData || ingredient.isExampleData;

    const mass = resolveIngredientMassGrams(line, ingredient);
    if (!mass.ok || mass.grams === undefined) {
      unresolved.push({ ingredientId: line.ingredientId, reason: mass.reason ?? "missing_density" });
      continue;
    }

    const evidence = evidenceByIngredientId.get(ingredient.id) ?? [];
    const ingredientScore = healthScore({ ingredient, evidence });
    resolved.push({
      ingredientId: ingredient.id,
      name: ingredient.canonicalName,
      grams: mass.grams,
      value: ingredientScore.value,
      confidence: ingredientScore.confidence,
      evidenceIds: ingredientScore.explanation.evidenceIds,
    });
  }

  const totalLines = recipe.ingredients.length;
  const totalResolvedMass = resolved.reduce((sum, r) => sum + r.grams, 0);

  const caveats: string[] = [
    "Foreløpig heuristisk oppskriftsaggregering (health-recipe@0.2.0) – ikke en validert helseskår.",
    "Verdien er et massevektet snitt av ingrediensenes per-100g helseskår (health@0.2.0); basis per_100g.",
  ];
  const factors: ScoreExplanation["factors"] = [];
  const usedEvidenceIds = new Set<string>();

  let value: number;
  let confidence: number;

  if (resolved.length === 0 || totalResolvedMass <= 0) {
    // Ingen beregnbare linjer: baseline-skår med confidence 0 (bevisst, enkelt API).
    value = RECIPE_BASELINE;
    confidence = 0;
    caveats.push("Ingen ingredienser kunne beregnes; baseline-skår (50) med confidence 0.");
  } else {
    const weightedValue =
      resolved.reduce((sum, r) => sum + r.grams * r.value, 0) / totalResolvedMass;
    const weightedConfidence =
      resolved.reduce((sum, r) => sum + r.grams * r.confidence, 0) / totalResolvedMass;
    // Dekning er andel linjer som kunne inkluderes. Masse for uløste linjer er ukjent, så
    // linjeandel er den ærlige tilnærmingen til "hvor mye av oppskriften som er dekket".
    const coverage = resolved.length / totalLines;

    value = clamp(weightedValue, SCORE_FLOOR, SCORE_CEIL);
    confidence = clamp(coverage * weightedConfidence, 0, 1);

    for (const r of resolved) {
      const massShare = r.grams / totalResolvedMass;
      factors.push({
        label: r.name,
        contribution: massShare * r.value,
        weight: massShare,
        evidenceIds: r.evidenceIds,
        note: `${r.grams} g (andel ${(massShare * 100).toFixed(1)} %), helse ${r.value}, confidence ${r.confidence.toFixed(2)}`,
      });
      for (const id of r.evidenceIds) usedEvidenceIds.add(id);
    }
  }

  for (const u of unresolved) {
    const why = u.reason === "missing_ingredient" ? "mangler ingrediensdata" : "mangler tetthet (ml→g)";
    caveats.push(`Linje "${u.ingredientId}" utelatt: ${why}.`);
  }
  if (unresolved.length > 0) {
    caveats.push(`Ufullstendig dekning: ${resolved.length} av ${totalLines} linjer inkludert.`);
  }
  if (anyExampleData) {
    caveats.push("Eksempeldata – ikke en reell vurdering.");
  }

  // Forklarende per-porsjon-massekontekst (IKKE skårbasis – verdien er fortsatt per 100 g).
  const servingMass = estimateServingMassGrams(recipe, ingredientsById);
  caveats.push(
    `Total beregnet masse: ${servingMass.totalResolvedMassGrams.toFixed(1)} g over ` +
      `${servingMass.resolvedLines}/${servingMass.totalLines} linjer ` +
      `(massedekning ${(servingMass.massCoverage * 100).toFixed(0)} %).`,
  );
  caveats.push(
    `Estimert porsjonsmasse: ${servingMass.estimatedServingMassGrams.toFixed(1)} g per porsjon ` +
      `(${servingMass.servings} porsjon(er)), basert på løst massegrunnlag – ikke skårbasis.`,
  );
  if (!servingMass.complete) {
    caveats.push(
      `Porsjonsmassen er ufullstendig: ${servingMass.unresolvedMassLines.length} linje(r) mangler masse.`,
    );
  }

  const explanation: ScoreExplanation = {
    summary: `Massevektet helseskår for oppskrift fra ${resolved.length} av ${totalLines} ingrediens(er).`,
    factors,
    evidenceIds: [...usedEvidenceIds],
    caveats,
  };

  return Score.parse({
    subjectType: "recipe",
    subjectId: recipe.id,
    dimension: "health",
    basis: "per_100g",
    value,
    confidence,
    formulaVersion: FORMULA_VERSIONS.healthRecipe,
    dataVersion: HEALTH_RECIPE_DATA_VERSION,
    computedAt: options.computedAt ?? new Date().toISOString(),
    explanation,
    isExampleData: anyExampleData,
  });
}
