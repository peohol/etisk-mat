import type { EvidenceItem, Ingredient, Recipe } from "@etisk-mat/domain";
import { resolveRecipeMassLines, type UnresolvedMassLine } from "./mass";
import { dataMassCoverage, meetsMassDataCoverage, normalizeMinCoverage } from "./massCoverage";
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
 *
 * Dekningsgate (ADR 20261214-0rc7): kr/porsjon gis bare når minst 90 % av rettens masse er løst og
 * minst 90 % av den løste massen har pris (samme gate som energigrunnlaget). Under terskelen er
 * `price` udefinert («mangler»): en delsum av en liten del av retten ser ut som prisen for hele retten.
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
  /** Laveste dekning (masse og pris etter masse) for å gi kr/porsjon. Standard 0,9. */
  minCoverage?: number;
  /**
   * Ingredienser der pris er «ikke aktuelt» (springvann, ADR 0139). De koster 0, teller som dekket og
   * gjør ikke summen til et minstemål.
   */
  notApplicableIngredientIds?: ReadonlySet<string>;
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
  unresolvedMassLines: UnresolvedMassLine[];
  /** Andel av den løste massen som har pris, i [0, 1]. */
  priceMassCoverage: number;
  /**
   * Kostnad per porsjon, bare når dekningen er tilstrekkelig (se dekningsgaten). Udefinert betyr
   * «mangler», aldri 0.
   */
  price?: PricePerServing;
  /**
   * Ingredienser i retten uten pris (masse-løste linjer uten prisbevis og linjer uten masse),
   * hver ingrediens én gang. Lar visningen si hva som mangler.
   */
  missingPriceIngredientIds: string[];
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
  const minCoverage = normalizeMinCoverage(input.minCoverage);
  const notApplicable = input.notApplicableIngredientIds ?? new Set<string>();
  // Underoppskrift-utflating (ADR 0120): flat ut subRecipeId-linjer FØR kostnaden summeres.
  const flattened = input.recipesById
    ? buildEffectiveRecipe(input.recipe, { recipesById: input.recipesById, ingredientsById })
    : null;
  const recipe = flattened?.effectiveRecipe ?? input.recipe;
  const subRecipeCaveats = flattened?.caveats ?? [];
  const servings = recipe.servings;

  const massLines = resolveRecipeMassLines(recipe, ingredientsById);
  const {
    resolvedMassLines,
    unresolvedMassLines,
    totalLines,
    resolvedLines,
    totalResolvedMassGrams,
  } = massLines;
  const estimatedServingMassGrams = servings > 0 ? totalResolvedMassGrams / servings : 0;
  const massCoverage = totalLines === 0 ? 0 : resolvedLines / totalLines;

  let total = 0;
  let contributingLines = 0;
  let notApplicableLines = 0;
  let pricedMassGrams = 0;
  const missing = new Set<string>();
  const lineItems: RecipePriceLineItem[] = [];
  for (const l of resolvedMassLines) {
    const perGram = findPricePerGram(
      evidenceByIngredientId.get(l.ingredientId) ?? [],
      l.ingredientId,
    );
    if (perGram === undefined) {
      if (notApplicable.has(l.ingredientId)) {
        notApplicableLines += 1;
        pricedMassGrams += l.grams;
      } else {
        missing.add(l.ingredientId);
      }
      continue;
    }
    const costTotalNok = l.grams * perGram;
    total += costTotalNok;
    contributingLines += 1;
    pricedMassGrams += l.grams;
    lineItems.push({
      ingredientId: l.ingredientId,
      grams: l.grams,
      nokPerKg: perGram * 1000,
      costTotalNok,
      costPerServingNok: servings > 0 ? costTotalNok / servings : 0,
    });
  }
  const blockingUnresolved = unresolvedMassLines.filter((u) => !notApplicable.has(u.ingredientId));
  for (const u of blockingUnresolved) missing.add(u.ingredientId);
  // Linjer uten masse der pris er «ikke aktuelt», trekker ikke ned massedekningen.
  const coverageBasis = {
    ...massLines,
    unresolvedMassLines: blockingUnresolved,
    totalLines: totalLines - (unresolvedMassLines.length - blockingUnresolved.length),
  };
  const priceMassCoverage = dataMassCoverage(coverageBasis, pricedMassGrams);
  const sufficientCoverage =
    contributingLines > 0 && meetsMassDataCoverage(coverageBasis, pricedMassGrams, minCoverage);
  const price: PricePerServing | undefined = sufficientCoverage
    ? {
        nokPerServing: servings > 0 ? total / servings : 0,
        contributingLines,
        complete: contributingLines + notApplicableLines === resolvedLines,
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
  if (contributingLines === 0) {
    caveats.push("nok: ingen prisbevis funnet; ingen kostnad kunne beregnes.");
  } else if (price === undefined) {
    caveats.push(
      `nok: for lav prisdekning (${Math.round(priceMassCoverage * 100)} % av massen har pris, ` +
        `krav ${Math.round(minCoverage * 100)} %); kr/porsjon mangler.`,
    );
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
    priceMassCoverage,
    price,
    missingPriceIngredientIds: [...missing],
    lineItems,
    complete: blockingUnresolved.length === 0 && price !== undefined && price.complete,
    caveats,
  };
}
