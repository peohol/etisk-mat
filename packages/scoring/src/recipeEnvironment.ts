import type { EvidenceItem, Ingredient, Recipe } from "@etisk-mat/domain";
import { resolveRecipeMassLines, type MassResolutionReason } from "./mass";
import { buildEffectiveRecipe } from "./subRecipeFlatten";

/**
 * Faktabaserte per-porsjon-miljømengder for en oppskrift.
 *
 * Dette er IKKE en skår: ingen normalisert 0–100-verdi, ingen `Score`, ingen terskler. Funksjonen
 * summerer konkrete miljømengder (kg CO2e, liter vann, m² areal) fra `EvidenceItem`-tall, vektet
 * etter løst masse, og deler på `recipe.servings`. Samme faktabaserte mønster som
 * `estimateRecipeNutrientsPerServing` (ADR 0021, strategi C) – bare for miljødimensjonen. Foreløpig
 * og ikke validert.
 *
 * Per ingrediens med løst masse: `bidrag = massGrams × (evidenceValue / divisor)` per indikator, der
 * `divisor` er 100 for `per_100g`-bevis og 1000 for `per_kg`-bevis; summer over oppskriften og del på
 * `servings`. Manglende masse eller manglende bevis kaster ikke – det gir delsummer/ufullstendig
 * dekning med tydelige `caveats`.
 */

/** Miljøindikatorer (EvidenceValueUnit) vi summerer per porsjon. */
export const ENVIRONMENT_UNITS = ["kg_co2e", "l_water", "m2_land"] as const;
export type EnvironmentUnit = (typeof ENVIRONMENT_UNITS)[number];

export interface RecipeEnvironmentInput {
  recipe: Recipe;
  ingredientsById: ReadonlyMap<string, Ingredient>;
  evidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>;
  /**
   * Valgfritt oppslag for underoppskrifter (ADR 0120). Når oppgitt, flates `subRecipeId`-linjer ut til
   * underoppskriftens egne, masse-skalerte ingredienslinjer FØR miljømengdene summeres (prinsipp 8).
   * Uten oppslaget (eller uten subRecipeId-linjer) er oppførselen identisk som før.
   */
  recipesById?: ReadonlyMap<string, Recipe>;
}

export interface EnvironmentAmountPerServing {
  /** Mengde per porsjon i indikatorens enhet. Delsum hvis ikke alle masse-løste linjer hadde bevis. */
  amountPerServing: number;
  /** Antall masse-løste linjer som bidro med bevis for denne indikatoren. */
  contributingLines: number;
  /** True hvis alle masse-løste linjer hadde bevis for denne indikatoren. */
  complete: boolean;
}

export interface RecipeEnvironmentPerServing {
  servings: number;
  totalResolvedMassGrams: number;
  estimatedServingMassGrams: number;
  /** Andel linjer som fikk masse (linjebasert; masse for uløste linjer er ukjent). */
  massCoverage: number;
  resolvedLines: number;
  totalLines: number;
  unresolvedMassLines: { ingredientId: string; reason: MassResolutionReason }[];
  /** Per-porsjon-mengde per indikator som minst én linje hadde bevis for. */
  environmentPerServing: Partial<Record<EnvironmentUnit, EnvironmentAmountPerServing>>;
  /** True bare hvis ALL masse er løst OG alle indikatorer er fullt dekket. */
  complete: boolean;
  caveats: string[];
}

/**
 * Finner per-gram-bidraget for én indikator på én ingrediens (første treff). Støtter `per_100g` og
 * `per_kg`; andre basiser hoppes over (miljøtall kombineres med masse, ikke per porsjon/stk).
 */
export function findEnvironmentPerGram(
  evidence: EvidenceItem[],
  ingredientId: string,
  unit: EnvironmentUnit,
): number | undefined {
  for (const ev of evidence) {
    if (ev.subjectType !== "ingredient") continue;
    if (ev.subjectId !== ingredientId) continue;
    if (ev.dimension !== "environment") continue;
    if (ev.valueUnit !== unit) continue;
    if (ev.value === undefined) continue;
    const value = Math.max(0, ev.value);
    if (ev.valueBasis === "per_100g") return value / 100;
    if (ev.valueBasis === "per_kg") return value / 1000;
  }
  return undefined;
}

/**
 * Estimerer miljømengder per porsjon for en oppskrift. Kaster aldri – manglende masse/bevis gir
 * delsummer og forklarende `caveats`, og senker dekningen.
 */
export function estimateRecipeEnvironmentPerServing(
  input: RecipeEnvironmentInput,
): RecipeEnvironmentPerServing {
  const { ingredientsById, evidenceByIngredientId } = input;
  // Underoppskrift-utflating (ADR 0120): flat ut subRecipeId-linjer FØR miljømengdene summeres.
  const flattened = input.recipesById
    ? buildEffectiveRecipe(input.recipe, { recipesById: input.recipesById, ingredientsById })
    : null;
  const recipe = flattened?.effectiveRecipe ?? input.recipe;
  const subRecipeCaveats = flattened?.caveats ?? [];
  const servings = recipe.servings;

  const {
    resolvedMassLines,
    unresolvedMassLines,
    totalLines,
    resolvedLines,
    totalResolvedMassGrams,
  } = resolveRecipeMassLines(recipe, ingredientsById);
  const estimatedServingMassGrams = servings > 0 ? totalResolvedMassGrams / servings : 0;
  const massCoverage = totalLines === 0 ? 0 : resolvedLines / totalLines;

  const environmentPerServing: Partial<Record<EnvironmentUnit, EnvironmentAmountPerServing>> = {};
  let allIndicatorsComplete = resolvedLines > 0;

  for (const unit of ENVIRONMENT_UNITS) {
    let total = 0;
    let contributingLines = 0;
    for (const l of resolvedMassLines) {
      const perGram = findEnvironmentPerGram(
        evidenceByIngredientId.get(l.ingredientId) ?? [],
        l.ingredientId,
        unit,
      );
      if (perGram === undefined) continue;
      total += l.grams * perGram;
      contributingLines += 1;
    }
    if (contributingLines === 0) {
      allIndicatorsComplete = false;
      continue;
    }
    const complete = contributingLines === resolvedLines;
    if (!complete) allIndicatorsComplete = false;
    environmentPerServing[unit] = {
      amountPerServing: servings > 0 ? total / servings : 0,
      contributingLines,
      complete,
    };
  }

  const caveats: string[] = [
    "Faktabaserte per-porsjon-miljømengder (ikke en normalisert miljøskår). Foreløpig, ikke validert.",
    ...subRecipeCaveats,
  ];
  for (const u of unresolvedMassLines) {
    const why =
      u.reason === "missing_ingredient" ? "mangler ingrediensdata" : "mangler tetthet (ml→g)";
    caveats.push(`Linje "${u.ingredientId}" uten masse: ${why}.`);
  }
  if (unresolvedMassLines.length > 0) {
    caveats.push(
      `Ufullstendig massegrunnlag: ${resolvedLines} av ${totalLines} linjer har masse; porsjonsmengdene er delsummer.`,
    );
  }
  for (const unit of ENVIRONMENT_UNITS) {
    const entry = environmentPerServing[unit];
    if (entry === undefined) {
      caveats.push(`${unit}: ingen bevis funnet; utelatt fra per-porsjon-mengdene.`);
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
    environmentPerServing,
    complete: unresolvedMassLines.length === 0 && allIndicatorsComplete,
    caveats,
  };
}
