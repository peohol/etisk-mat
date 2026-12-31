import {
  ediblePrice,
  lineEdibleFraction,
  type EdiblePriceGap,
  type EdiblePriceInput,
  type EvidenceItem,
  type Ingredient,
  type Recipe,
  type RecipeIngredient,
  type WeightFacts,
  withoutCoating,
} from "@etisk-mat/domain";
import { resolveRecipeMassLines, type UnresolvedMassLine } from "./mass";
import {
  dataMassCoverage,
  isNegligibleMassLine,
  meetsMassDataCoverage,
  normalizeMinCoverage,
  withoutNotApplicableLines,
} from "./massCoverage";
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
 * Spiselig andel (issue #645, `recipe-price@1.1.0`): mengdene i oppskriften er spiselig vekt, så kiloprisen
 * for en hel butikkvare deles på matvarens spiselige andel (`ediblePrice` i domenet). Kan prisen ikke
 * rettes fordi andelen eller merket på varen mangler, brukes den som den er, og ingrediensen står i
 * `uncorrectedPriceIngredientIds`. Er vekten i oppskriften oppgitt med bein eller skall, prises vekten man
 * kjøper (issue #868, `recipe-price@1.3.0`), med skinnet når oppskriften bruker kjøttet uten (issue #886,
 * `recipe-price@1.4.0`). Panering prises i sin helhet, også det som ikke fester seg (issue #869,
 * `recipe-price@1.5.0`). En vare som veies og spises med skallet, prises etter vekten den har (`recipe-price@1.6.0`).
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
  /**
   * Prisobservasjonene prisbevisene er bygget fra (hel eller renset vare, og «typisk spenn»). En ingrediens
   * uten observasjon prises fra prisbeviset alene, og da er det ukjent om varen er hel.
   */
  priceByIngredientId?: ReadonlyMap<string, EdiblePriceInput>;
  /** Spiselig andel av varen slik den selges, per matvarekode (`soldEdibleFractionByFoodId`). */
  soldFractionByFoodId: ReadonlyMap<string, number>;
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
  /** Løst masse for linjen (gram) brukt i beregningen. For panering: alt, også det som ikke spises. */
  grams: number;
  /** Ingrediensens pris per spiselig kilo (NOK/kg). */
  nokPerKg: number;
  /** Linjens kostnad for hele oppskriften (NOK) = grams × nokPerKg / 1000. */
  costTotalNok: number;
  /** Linjens kostnad per porsjon (NOK). */
  costPerServingNok: number;
  /** Samme kostnad med nedre og øvre «typiske» pris. Lik `costPerServingNok` uten et spenn. */
  costPerServingLowNok: number;
  costPerServingHighNok: number;
  /** Om prisen har et «typisk spenn». */
  hasBand: boolean;
  /** Satt når prisen ikke kunne rettes for det som ikke spises. */
  gap?: EdiblePriceGap;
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
   * Kr per porsjon til å rangere retter etter. Udefinert når en ingrediens med oppgitt mengde mangler pris, også over
   * dekningsgaten: lette varer kan være dyre, og en ukjent pris skal ikke få retten til å se billig ut. Varer uten
   * oppgitt mengde («etter smak», pynt) og laurbærblad har ingen pris å savne.
   */
  comparableNokPerServing?: number;
  /**
   * Ingredienser i retten uten pris (masse-løste linjer uten prisbevis og linjer uten masse),
   * hver ingrediens én gang. Lar visningen si hva som mangler.
   */
  missingPriceIngredientIds: string[];
  /**
   * Ingredienser der prisen ikke kunne rettes for skall, stein o.l., fordi spiselig andel eller merket på
   * varen mangler. Prisen kan da være for lav.
   */
  uncorrectedPriceIngredientIds: string[];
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

/** Kostnaden for én linje (NOK, hele oppskriften), og kiloprisen den er regnet med. */
export interface LinePrice {
  /** Pris per spiselig kilo (NOK/kg). */
  nokPerKg: number;
  centralNok: number;
  lowNok: number;
  highNok: number;
  hasBand: boolean;
  gap?: EdiblePriceGap;
}

/**
 * Prisen for én oppskriftslinje med løst masse, eller undefined uten prisbevis. Den eneste veien fra
 * kilopris til kroner for en linje; oppskriftssummen og nettsidens oppdeling bruker den samme. `grams` er
 * massen av `withoutCoating(line)`, så prisen gjelder all paneringen man kjøper (#869).
 */
export function estimateLinePrice(input: {
  line: RecipeIngredient;
  grams: number;
  ingredient: WeightFacts | undefined;
  evidence: EvidenceItem[];
  price?: EdiblePriceInput;
  soldFractionByFoodId: ReadonlyMap<string, number>;
}): LinePrice | undefined {
  const { line, grams } = input;
  const perGram = findPricePerGram(input.evidence, line.ingredientId);
  if (perGram === undefined) return undefined;
  const price: EdiblePriceInput = input.price ?? { nokPerKg: perGram * 1000, basis: "weight" };
  // `grams` er spiselig vekt. Delt på andelen av varen som spises, blir en hel vare priset etter vekten man
  // kjøper, også når oppskriften oppgir vekten med bein (#868, #886).
  const { nokPerKg, nokPerKgLow, nokPerKgHigh, gap } = ediblePrice(
    price,
    lineEdibleFraction(line, input.ingredient, input.soldFractionByFoodId),
  );
  const kg = grams / 1000;
  return {
    nokPerKg,
    centralNok: kg * nokPerKg,
    lowNok: kg * (nokPerKgLow ?? nokPerKg),
    highNok: kg * (nokPerKgHigh ?? nokPerKg),
    hasBand: nokPerKgLow !== undefined && nokPerKgHigh !== undefined,
    ...(gap ? { gap } : {}),
  };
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
  const eaten = flattened?.effectiveRecipe ?? input.recipe;
  // Man kjøper også panering som blir igjen i formen, så prisen regnes av alt oppskriften oppgir (#869).
  const recipe = { ...eaten, ingredients: eaten.ingredients.map(withoutCoating) };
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
  const uncorrected = new Set<string>();
  const lineItems: RecipePriceLineItem[] = [];
  for (const l of resolvedMassLines) {
    const linePrice = estimateLinePrice({
      line: recipe.ingredients[l.lineIndex]!,
      grams: l.grams,
      ingredient: ingredientsById.get(l.ingredientId),
      evidence: evidenceByIngredientId.get(l.ingredientId) ?? [],
      price: input.priceByIngredientId?.get(l.ingredientId),
      soldFractionByFoodId: input.soldFractionByFoodId,
    });
    if (linePrice === undefined) {
      if (notApplicable.has(l.ingredientId)) {
        notApplicableLines += 1;
        pricedMassGrams += l.grams;
      } else {
        missing.add(l.ingredientId);
      }
      continue;
    }
    const costTotalNok = linePrice.centralNok;
    const perServing = (nok: number) => (servings > 0 ? nok / servings : 0);
    if (linePrice.gap) uncorrected.add(l.ingredientId);
    total += costTotalNok;
    contributingLines += 1;
    pricedMassGrams += l.grams;
    lineItems.push({
      ingredientId: l.ingredientId,
      grams: l.grams,
      nokPerKg: linePrice.nokPerKg,
      costTotalNok,
      costPerServingNok: perServing(costTotalNok),
      costPerServingLowNok: perServing(linePrice.lowNok),
      costPerServingHighNok: perServing(linePrice.highNok),
      hasBand: linePrice.hasBand,
      ...(linePrice.gap ? { gap: linePrice.gap } : {}),
    });
  }
  const coverageBasis = withoutNotApplicableLines(massLines, notApplicable);
  const blockingUnresolved = coverageBasis.unresolvedMassLines;
  for (const u of blockingUnresolved) missing.add(u.ingredientId);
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

  const comparable =
    price?.complete && price.nokPerServing > 0 && blockingUnresolved.every(isNegligibleMassLine);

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
  if (uncorrected.size > 0) {
    caveats.push(
      `Prisen er ikke rettet for skall, stein o.l. for: ${[...uncorrected].join(", ")} (spiselig andel ` +
        "eller hel/renset vare er ukjent).",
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
    comparableNokPerServing: comparable ? price.nokPerServing : undefined,
    missingPriceIngredientIds: [...missing],
    uncorrectedPriceIngredientIds: [...uncorrected],
    lineItems,
    complete: blockingUnresolved.length === 0 && price !== undefined && price.complete,
    caveats,
  };
}
