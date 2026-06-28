import type { EvidenceItem, Ingredient, Recipe } from "@etisk-mat/domain";
import { resolveRecipeMassLines, type MassResolutionReason } from "./mass";
import { buildEffectiveRecipe } from "./subRecipeFlatten";

/**
 * Faktabasert kostnad per porsjon for en oppskrift.
 *
 * Dette er IKKE en skår: ingen normalisert 0–100-verdi, ingen `Score`, ingen terskler. Funksjonen
 * summerer konkret pris (NOK) fra `EvidenceItem`-tall, vektet etter løst masse, og deler på
 * `recipe.servings`. Samme faktabaserte mønster som `estimateRecipeNutrientsPerServing`/
 * `estimateRecipeEnvironmentPerServing` (ADR 0021, strategi C). Foreløpig og ikke validert.
 *
 * Per ingrediens med løst masse: `bidrag = massGrams × (nokVerdi / divisor)`, der `divisor` er 100
 * for `per_100g`-bevis og 1000 for `per_kg`-bevis; summer og del på `servings`. Bare masse-baserte
 * priser (`per_100g`/`per_kg`) håndteres – per-stk/absolutt pris kombineres ikke via masse og hoppes
 * over. Manglende masse eller manglende prisbevis kaster ikke – det gir delsummer/ufullstendig
 * dekning med tydelige `caveats`.
 */

export interface RecipePriceInput {
  recipe: Recipe;
  ingredientsById: ReadonlyMap<string, Ingredient>;
  evidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>;
  /**
   * Valgfritt oppslag for underoppskrifter (ADR 0120). Når oppgitt, flates `subRecipeId`-linjer ut til
   * underoppskriftens egne, masse-skalerte ingredienslinjer FØR kostnaden summeres (prinsipp 8). Uten
   * oppslaget (eller uten subRecipeId-linjer) er oppførselen identisk som før.
   */
  recipesById?: ReadonlyMap<string, Recipe>;
}

export interface PricePerServing {
  /** Kostnad per porsjon i NOK. Delsum hvis ikke alle masse-løste linjer hadde prisbevis. */
  nokPerServing: number;
  /** Antall masse-løste linjer som bidro med prisbevis. */
  contributingLines: number;
  /** True hvis alle masse-løste linjer hadde prisbevis. */
  complete: boolean;
}

/** Per-ingrediens-bidrag til kr/porsjon-estimatet, for en forklarbar oppdeling i visningen. */
export interface RecipePriceLineItem {
  ingredientId: string;
  /** Løst masse for linjen (gram) brukt i beregningen. */
  grams: number;
  /** Ingrediensens enhetspris (NOK/kg) fra prisbeviset. */
  nokPerKg: number;
  /** Linjens kostnad for hele oppskriften (NOK) = grams × nokPerKg / 1000. */
  costTotalNok: number;
  /** Linjens kostnad per porsjon (NOK). */
  costPerServingNok: number;
}

export interface RecipePricePerServing {
  servings: number;
  totalResolvedMassGrams: number;
  estimatedServingMassGrams: number;
  /** Andel linjer som fikk masse (linjebasert; masse for uløste linjer er ukjent). */
  massCoverage: number;
  resolvedLines: number;
  totalLines: number;
  unresolvedMassLines: { ingredientId: string; reason: MassResolutionReason }[];
  /** Kostnad per porsjon, hvis minst én linje hadde prisbevis. */
  price?: PricePerServing;
  /** Per-ingrediens-oppdeling (kun linjer med både masse og prisbevis), for forklarbar visning. */
  lineItems: RecipePriceLineItem[];
  /** True bare hvis ALL masse er løst OG alle masse-løste linjer hadde prisbevis. */
  complete: boolean;
  caveats: string[];
}

/** Finner per-gram-prisen (NOK) for én ingrediens (første treff). Støtter `per_100g` og `per_kg`. */
export function findPricePerGram(
  evidence: EvidenceItem[],
  ingredientId: string,
): number | undefined {
  for (const ev of evidence) {
    if (ev.subjectType !== "ingredient") continue;
    if (ev.subjectId !== ingredientId) continue;
    if (ev.dimension !== "price") continue;
    if (ev.valueUnit !== "nok") continue;
    if (ev.value === undefined) continue;
    const value = Math.max(0, ev.value);
    if (ev.valueBasis === "per_100g") return value / 100;
    if (ev.valueBasis === "per_kg") return value / 1000;
  }
  return undefined;
}

/**
 * Estimerer kostnad per porsjon for en oppskrift. Kaster aldri – manglende masse/prisbevis gir
 * delsummer og forklarende `caveats`, og senker dekningen.
 */
export function estimateRecipePricePerServing(input: RecipePriceInput): RecipePricePerServing {
  const { ingredientsById, evidenceByIngredientId } = input;
  // Underoppskrift-utflating (ADR 0120): flat ut subRecipeId-linjer FØR kostnaden summeres.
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

  let total = 0;
  let contributingLines = 0;
  const lineItems: RecipePriceLineItem[] = [];
  for (const l of resolvedMassLines) {
    const perGram = findPricePerGram(
      evidenceByIngredientId.get(l.ingredientId) ?? [],
      l.ingredientId,
    );
    if (perGram === undefined) continue;
    const costTotalNok = l.grams * perGram;
    total += costTotalNok;
    contributingLines += 1;
    lineItems.push({
      ingredientId: l.ingredientId,
      grams: l.grams,
      nokPerKg: perGram * 1000,
      costTotalNok,
      costPerServingNok: servings > 0 ? costTotalNok / servings : 0,
    });
  }
  const price: PricePerServing | undefined =
    contributingLines > 0
      ? {
          nokPerServing: servings > 0 ? total / servings : 0,
          contributingLines,
          complete: contributingLines === resolvedLines,
        }
      : undefined;

  const caveats: string[] = [
    "Faktabasert kostnad per porsjon (ikke en normalisert prisskår). Foreløpig, ikke validert. " +
      "Kun masse-baserte priser (per_100g/per_kg); per-stk/absolutt pris håndteres ikke.",
    ...subRecipeCaveats,
  ];
  for (const u of unresolvedMassLines) {
    const why =
      u.reason === "missing_ingredient" ? "mangler ingrediensdata" : "mangler tetthet (ml→g)";
    caveats.push(`Linje "${u.ingredientId}" uten masse: ${why}.`);
  }
  if (unresolvedMassLines.length > 0) {
    caveats.push(
      `Ufullstendig massegrunnlag: ${resolvedLines} av ${totalLines} linjer har masse; kostnaden er en delsum.`,
    );
  }
  if (price === undefined) {
    caveats.push("nok: ingen prisbevis funnet; ingen kostnad kunne beregnes.");
  } else if (!price.complete) {
    caveats.push(
      `nok: kun ${price.contributingLines} av ${resolvedLines} masse-løste linjer har prisbevis; delsum.`,
    );
  }
  if (resolvedLines === 0) {
    caveats.push("Ingen linjer fikk masse; ingen kostnad kunne beregnes.");
  }

  return {
    servings,
    totalResolvedMassGrams,
    estimatedServingMassGrams,
    massCoverage,
    resolvedLines,
    totalLines,
    unresolvedMassLines,
    price,
    lineItems,
    complete: unresolvedMassLines.length === 0 && price !== undefined && price.complete,
    caveats,
  };
}
