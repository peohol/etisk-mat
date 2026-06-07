import type { Ingredient, Recipe, RecipeIngredient } from "@etisk-mat/domain";

/**
 * Tetthetsbasert masseberegning for oppskriftsingredienser (volum → masse).
 *
 * Et lite, forklarbart beregningslag som gjør en oppskriftslinjes KANONISKE mengde (g/ml) om til
 * masse i gram, ved å bruke `Ingredient.densityGramPerMl` når kanonisk enhet er `ml`. Det henter
 * ingen data og endrer ingen database – det leser kun domeneobjektene kalleren oppgir.
 *
 * Forklarbarhet: funksjonene returnerer et STRUKTURERT resultat (ikke bare et tall), med status,
 * årsak ved feil og hvilke antakelser som ble gjort. Dette er grunnlaget for at en senere
 * helse-/miljøaggregering kan vekte etter masse OG forklare når masse ikke kunne fastsettes.
 *
 * Provenance: `densityGramPerMl` BØR ha `AttributeProvenance` (kilde/bevis) før verdien brukes i
 * PUBLISERTE skårer. Dette laget innfører ingen ny provenance-logikk og håndhever det ikke; en
 * publiseringsflyt må sjekke det. Se docs/scoring/principles.md.
 *
 * `stk`: en `stk`-linje er allerede løst til kanonisk g/ml ved oppskriftsbygging (standardvekt
 * `gramPerPiece` eller eksplisitt `canonicalQuantity`, se ADR 0006), så den konsumeres her via
 * `canonicalUnit`/`canonicalQuantity` som alle andre linjer. Ingen egen `stk`-håndtering trengs nå.
 * TODO(mass-from-pieces): hvis vi senere vil utlede masse direkte fra antall stykk uten å gå via
 * `canonicalQuantity`, kan en `gramPerPiece`-basert variant legges til (kun når verdien er belagt).
 */

/** Hvorfor masse ikke kunne fastsettes for en linje. */
export type MassResolutionReason = "missing_density" | "missing_ingredient";

/** Strukturert, forklarbart masseresultat for én oppskriftslinje. */
export interface IngredientMassResult {
  ingredientId: string;
  ok: boolean;
  /** Masse i gram når `ok` er true. */
  grams?: number;
  /** Årsak når `ok` er false. */
  reason?: MassResolutionReason;
  /** Menneskelesbare antakelser/begrunnelser (norsk bokmål) for forklarbarhet. */
  assumptions: string[];
}

/** Estimat for total masse i en oppskrift, med dekningsinfo. */
export interface RecipeMassEstimate {
  /** True bare hvis ALLE linjer kunne løses. */
  ok: boolean;
  /** Sum av de løste linjenes masse (gram). Delsum når `ok` er false. */
  totalGrams: number;
  resolvedCount: number;
  totalCount: number;
  /** Resultat per linje, i oppskriftens rekkefølge. */
  perIngredient: IngredientMassResult[];
  /** Linjene som ikke kunne løses (delmengde av `perIngredient`). */
  unresolved: IngredientMassResult[];
}

/**
 * Løser massen (gram) for én oppskriftslinje ut fra dens kanoniske mengde og ingrediensens tetthet.
 *
 *  - kanonisk enhet `g`  → returnerer `canonicalQuantity` direkte.
 *  - kanonisk enhet `ml` + `densityGramPerMl` → returnerer `canonicalQuantity * densityGramPerMl`.
 *  - kanonisk enhet `ml` uten tetthet → `ok: false`, `reason: "missing_density"` (kaster ikke).
 */
export function resolveIngredientMassGrams(
  recipeIngredient: RecipeIngredient,
  ingredient: Ingredient,
): IngredientMassResult {
  const ingredientId = recipeIngredient.ingredientId;
  const { canonicalQuantity, canonicalUnit } = recipeIngredient;

  if (canonicalUnit === "g") {
    return {
      ingredientId,
      ok: true,
      grams: canonicalQuantity,
      assumptions: ["Kanonisk enhet er gram; ingen tetthet nødvendig."],
    };
  }

  // canonicalUnit === "ml": volum → masse krever tetthet.
  const density = ingredient.densityGramPerMl;
  if (density === undefined) {
    return {
      ingredientId,
      ok: false,
      reason: "missing_density",
      assumptions: [
        `Kanonisk enhet er ml (${canonicalQuantity} ml), men ingrediensen mangler densityGramPerMl; kan ikke konvertere til gram.`,
      ],
    };
  }
  return {
    ingredientId,
    ok: true,
    grams: canonicalQuantity * density,
    assumptions: [`Volum→masse: ${canonicalQuantity} ml × ${density} g/ml.`],
  };
}

/**
 * Løser massen for alle linjene i en oppskrift. `ingredientsById` må inneholde ingrediensdataene
 * linjene peker på (via `ingredientId`). Linjer uten matchende ingrediens får
 * `reason: "missing_ingredient"`.
 */
export function resolveRecipeIngredientMasses(
  recipe: Recipe,
  ingredientsById: ReadonlyMap<string, Ingredient>,
): IngredientMassResult[] {
  return recipe.ingredients.map((line) => {
    const ingredient = ingredientsById.get(line.ingredientId);
    if (ingredient === undefined) {
      return {
        ingredientId: line.ingredientId,
        ok: false,
        reason: "missing_ingredient",
        assumptions: ["Fant ikke ingrediensdata; kan ikke slå opp tetthet."],
      };
    }
    return resolveIngredientMassGrams(line, ingredient);
  });
}

/**
 * Estimerer total masse (gram) for en oppskrift. `ok` er true bare når ALLE linjer ble løst;
 * `totalGrams` er likevel summen av de løste linjene (delsum) for delvis forklarbarhet.
 */
export function estimateRecipeTotalMassGrams(
  recipe: Recipe,
  ingredientsById: ReadonlyMap<string, Ingredient>,
): RecipeMassEstimate {
  const perIngredient = resolveRecipeIngredientMasses(recipe, ingredientsById);
  const unresolved = perIngredient.filter((result) => !result.ok);
  const totalGrams = perIngredient.reduce((sum, result) => sum + (result.grams ?? 0), 0);
  return {
    ok: unresolved.length === 0,
    totalGrams,
    resolvedCount: perIngredient.length - unresolved.length,
    totalCount: perIngredient.length,
    perIngredient,
    unresolved,
  };
}
