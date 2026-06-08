import type { EvidenceItem, Ingredient, Recipe } from "@etisk-mat/domain";
import { resolveRecipeMassLines, type MassResolutionReason } from "./mass";

/**
 * Faktabaserte per-porsjon-næringsmengder for en oppskrift.
 *
 * Dette er IKKE en skår: ingen normalisert 0–100-verdi, ingen `Score`, ingen `basis = per_serving`,
 * ingen terskler. Funksjonen summerer konkrete næringsmengder (gram) fra `EvidenceItem`-tall per
 * 100 g, vektet etter løst masse, og deler på `recipe.servings`. Foreløpig og ikke validert.
 *
 * Per ingrediens med løst masse: `bidrag = (massGrams / 100) × evidenceValue` per næringsstoff;
 * summer over oppskriften og del på `servings`. Manglende masse eller manglende bevis kaster ikke –
 * det gir delsummer/ufullstendig dekning med tydelige `caveats`.
 *
 * Se ADR 0021: dette er det faktabaserte steget (strategi C) før en eventuell normalisert
 * per-porsjon-skår.
 */

/**
 * Kjernenæringsstoff (per 100 g) – `health@0.2.0`-variablene. Disse avgjør `complete`: et fullt
 * resultat krever dekning for hele dette settet (slik det alltid har gjort).
 */
const CORE_NUTRIENT_UNITS = ["g_fiber", "g_protein", "g_salt", "g_sugar", "g_saturated_fat"] as const;

/**
 * Supplerende gram-makroer (fett, karbohydrat) for et mer komplett næringspanel. De RAPPORTERES når
 * bevis finnes, men kreves IKKE for `complete` og gir ingen «mangler bevis»-caveat når de er
 * fraværende – så det å legge dem til endrer ikke `complete`/caveats for eksisterende input.
 */
const SUPPLEMENTARY_NUTRIENT_UNITS = ["g_fat", "g_carbohydrate"] as const;

/** Alle gram-næringsstoff vi summerer per porsjon. Energi (`kcal`/`kJ`) håndteres ikke her. */
const NUTRIENT_UNITS = [...CORE_NUTRIENT_UNITS, ...SUPPLEMENTARY_NUTRIENT_UNITS] as const;
export type NutrientUnit = (typeof NUTRIENT_UNITS)[number];

const CORE_UNIT_SET: ReadonlySet<NutrientUnit> = new Set(CORE_NUTRIENT_UNITS);

export interface RecipeNutrientsInput {
  recipe: Recipe;
  ingredientsById: ReadonlyMap<string, Ingredient>;
  evidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>;
}

export interface NutrientPerServing {
  /** Gram per porsjon. Delsum hvis ikke alle masse-løste linjer hadde bevis for næringsstoffet. */
  gramsPerServing: number;
  /** Antall masse-løste linjer som bidro med bevis for dette næringsstoffet. */
  contributingLines: number;
  /** True hvis alle masse-løste linjer hadde bevis for dette næringsstoffet. */
  complete: boolean;
}

export interface RecipeNutrientsPerServing {
  servings: number;
  totalResolvedMassGrams: number;
  estimatedServingMassGrams: number;
  /** Andel linjer som fikk masse (linjebasert; masse for uløste linjer er ukjent). */
  massCoverage: number;
  resolvedLines: number;
  totalLines: number;
  unresolvedMassLines: { ingredientId: string; reason: MassResolutionReason }[];
  /** Per-porsjon-mengde per næringsstoff som minst én linje hadde bevis for. */
  nutrientsPerServing: Partial<Record<NutrientUnit, NutrientPerServing>>;
  /** True bare hvis ALL masse er løst OG alle næringsstoff er fullt dekket. */
  complete: boolean;
  caveats: string[];
}

/** Finner per-100g-verdien for ett næringsstoff på én ingrediens (første treff). */
function findNutrientValue(
  evidence: EvidenceItem[],
  ingredientId: string,
  unit: NutrientUnit,
): number | undefined {
  for (const ev of evidence) {
    if (ev.subjectType !== "ingredient") continue;
    if (ev.subjectId !== ingredientId) continue;
    if (ev.dimension !== "health") continue;
    if (ev.valueBasis !== "per_100g") continue;
    if (ev.valueUnit !== unit) continue;
    if (ev.value === undefined) continue;
    return Math.max(0, ev.value);
  }
  return undefined;
}

/**
 * Estimerer næringsmengder per porsjon for en oppskrift. Kaster aldri – manglende masse/bevis gir
 * delsummer og forklarende `caveats`, og senker dekningen.
 */
export function estimateRecipeNutrientsPerServing(
  input: RecipeNutrientsInput,
): RecipeNutrientsPerServing {
  const { recipe, ingredientsById, evidenceByIngredientId } = input;
  const servings = recipe.servings;

  const { resolvedMassLines, unresolvedMassLines, totalLines, resolvedLines, totalResolvedMassGrams } =
    resolveRecipeMassLines(recipe, ingredientsById);
  const estimatedServingMassGrams = servings > 0 ? totalResolvedMassGrams / servings : 0;
  const massCoverage = totalLines === 0 ? 0 : resolvedLines / totalLines;

  const nutrientsPerServing: Partial<Record<NutrientUnit, NutrientPerServing>> = {};
  let allNutrientsComplete = resolvedLines > 0;

  for (const unit of NUTRIENT_UNITS) {
    let total = 0;
    let contributingLines = 0;
    for (const l of resolvedMassLines) {
      const value = findNutrientValue(evidenceByIngredientId.get(l.ingredientId) ?? [], l.ingredientId, unit);
      if (value === undefined) continue;
      total += (l.grams / 100) * value;
      contributingLines += 1;
    }
    const isCore = CORE_UNIT_SET.has(unit);
    if (contributingLines === 0) {
      // Bare kjernenæringsstoff påvirker `complete`; supplerende makroer er valgfrie.
      if (isCore) allNutrientsComplete = false;
      continue;
    }
    const complete = contributingLines === resolvedLines;
    if (isCore && !complete) allNutrientsComplete = false;
    nutrientsPerServing[unit] = {
      gramsPerServing: servings > 0 ? total / servings : 0,
      contributingLines,
      complete,
    };
  }

  const caveats: string[] = [
    "Faktabaserte per-porsjon-næringsmengder (ikke en normalisert helseskår). Foreløpig, ikke validert.",
  ];
  for (const u of unresolvedMassLines) {
    const why = u.reason === "missing_ingredient" ? "mangler ingrediensdata" : "mangler tetthet (ml→g)";
    caveats.push(`Linje "${u.ingredientId}" uten masse: ${why}.`);
  }
  if (unresolvedMassLines.length > 0) {
    caveats.push(
      `Ufullstendig massegrunnlag: ${resolvedLines} av ${totalLines} linjer har masse; porsjonsmengdene er delsummer.`,
    );
  }
  for (const unit of NUTRIENT_UNITS) {
    const entry = nutrientsPerServing[unit];
    if (entry === undefined) {
      // Fraværende supplerende makroer er forventet/valgfritt – ingen caveat for dem.
      if (CORE_UNIT_SET.has(unit)) {
        caveats.push(`${unit}: ingen bevis funnet; utelatt fra per-porsjon-mengdene.`);
      }
    } else if (!entry.complete) {
      caveats.push(
        `${unit}: kun ${entry.contributingLines} av ${resolvedLines} masse-løste linjer har bevis; delsum.`,
      );
    }
  }
  if (resolvedLines === 0) {
    caveats.push("Ingen linjer fikk masse; ingen porsjonsmengder kunne beregnes.");
  }

  return {
    servings,
    totalResolvedMassGrams,
    estimatedServingMassGrams,
    massCoverage,
    resolvedLines,
    totalLines,
    unresolvedMassLines,
    nutrientsPerServing,
    complete: unresolvedMassLines.length === 0 && allNutrientsComplete,
    caveats,
  };
}
