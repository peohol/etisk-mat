import type {
  AdaptationNote,
  PersonalPortion,
  DisplayUnit,
  EvidenceItem,
  Ingredient,
  IngredientCategory,
  Recipe,
  RecipeMenuFacts,
  RecipeIngredient,
  Score,
  SourceType,
  IngredientDisplayOverride,
  LineQuantityRule,
  PracticalMeasure,
  RecipeAllergens,
  RecipeCategories,
  RecipeDiet,
  UncountedLineKind,
} from "@etisk-mat/domain";
import {
  UNCOUNTED_LINE_REASONS,
  applyIngredientDisplayOverride,
  applyRecipeOverrideIfAny,
  closedGapIngredientIds,
  describeAdaptation,
  cookedFormOfLine,
  currentRecipeReviewDecisions,
  gramPerPieceFor,
  weightFactsOfLine,
  hasServingRole,
  recipeAllergensOf,
  isFreshNote,
  recipeDietOf,
  recipeInstructionTexts,
  isCoatingRole,
  isFishForCoating,
  lineEdibleWeight,
  isEstimatedPortion,
  presentIngredientLine,
  purchaseName,
  isMetricInSource,
  practicalMeasure,
  withoutCoating,
} from "@etisk-mat/domain";
import {
  ENERGY_UNITS,
  ENVIRONMENT_UNITS,
  REPORTED_MICRONUTRIENT_UNITS,
  NUTRIENT_UNITS,
  energyBaseForScaling,
  estimateRecipeEnvironmentPerServing,
  estimateRecipeNutrientsPerServing,
  estimateLinePrice,
  estimateRecipePricePerServing,
  findEnvironmentPerGram,
  findNutrientValue,
  type RecipePriceLineItem,
  recipeScoresV2,
  resolveIngredientMassGrams,
  withCoatingShares,
  buildEffectiveRecipe,
  closedGapsForRecipe,
  unresolvedWeightLines,
  weightFactsUsed,
  checkSubRecipeLink,
  type SubRecipeLinkProblem,
  linesWithSubRecipes,
} from "@etisk-mat/scoring";
import type {
  EnergyUnit,
  EnvironmentUnit,
  MicronutrientUnit,
  NutrientUnit,
  RecipeEnvironmentPerServing,
  RecipeNutrientsPerServing,
  RecipeScoresV2Result,
} from "@etisk-mat/scoring";
import {
  matvaretabellenImport,
  personalPortionOf,
  soldEdibleFractionByFoodId,
} from "@etisk-mat/matvaretabellen";
import { isEnvironmentNotApplicable } from "@etisk-mat/impact";
import {
  KASSALAPP_LICENSE,
  KASSALAPP_PRICE_DENYLIST,
  KASSALAPP_TITLE,
} from "@etisk-mat/public-data";
import { scoreState } from "@etisk-mat/ui";
import type { SourceLike } from "@etisk-mat/ui";
import type { RecipeCardChip } from "@/components/RecipeCard";
import {
  distinctNutritionSourceTags,
  isNutrientEvidence,
} from "@/data/published-ingredient-detail";
import { pipelineWelfareEvidenceByIngredientId } from "@/data/sourced-impact";
import {
  loadPublishedPipelineData,
  loadPipelineReference,
  type PublishedPipelineData,
} from "@/data/published-recipes";
import { fixedAmountsOf, quantityRuleFor } from "@/data/quantity-rules";
import { SEED_BORROW_EXPANSION, type BorrowExpansion } from "@/data/ingredient-data-borrow";
import { servingsInfo, type ServingsInfo } from "@/lib/format-servings";
import { withStandardMeal, type WholeMealView } from "@/lib/whole-meal";
import { loadActiveBorrowExpansion } from "@/lib/supabase/ingredient-data-borrow";
import { loadClosedGapKeys } from "@/lib/supabase/gap-not-applicable";
import { type WelfareEvidenceExpansion } from "@/data/ingredient-welfare-source";
import { loadActiveWelfareExpansion } from "@/lib/supabase/ingredient-welfare-source";
import {
  SEED_PRICE_EXPANSION,
  type PriceAdjustment,
  type PriceExpansion,
} from "@etisk-mat/public-data";
import { SSB_PRICE_INDEX_SOURCE } from "@/data/ingredient-price";
import { earliestIsoDate } from "@/lib/format-date";
import { loadActivePriceExpansion } from "@/lib/supabase/ingredient-price-snapshot";
import {
  appAdminEvidenceExpansion,
  type AdminEvidenceExpansion,
} from "@/data/admin-evidence-expansion";
import { aliasesFor } from "@/data/ingredients";
import { loadActiveDisplayOverrides } from "@/lib/supabase/ingredient-display-override";
import { loadActiveAdminEvidenceExpansion } from "@/lib/supabase/ingredient-admin-evidence";
import { loadMenuFactsFor } from "@/lib/supabase/menu-facts";
import { loadActiveRecipeOverrides } from "@/lib/supabase/recipe-override";
import {
  substitutionsByRecipeId,
  resolveLineSubstitutions,
  type LineSubstitutionView,
} from "@/data/recipe-substitutions";
import type { GlobalSubstitutionView } from "@/lib/preferences/global-substitutions";
import { pipelineRecipesById } from "@/data/pipeline-recipes";
import { loadRecipeReviewDecisions } from "@/lib/supabase/recipe-review";

/** Korte, lesbare visningsnavn for miljøkildene (selve bevistitlene er lange og tekniske). */
const ENV_SOURCE_SHORT_NAME: Record<string, string> = {
  "src-poore-nemecek-2018": "Poore & Nemecek",
  "src-agribalyse": "AGRIBALYSE",
  "src-deduce-deforestation": "DeDuCE",
};

/** Gjør om kildemetadata til en attribusjons-SourceLike for miljødimensjonen. */
function toEnvironmentSourceLike(meta: {
  sourceRecordId?: string;
  title: string;
  sourceType: string;
  publisher?: string;
}): SourceLike {
  return {
    id: meta.sourceRecordId,
    title: (meta.sourceRecordId && ENV_SOURCE_SHORT_NAME[meta.sourceRecordId]) || meta.title,
    sourceType: meta.sourceType,
    publisher: meta.publisher,
    approvalStatus: "approved",
    allowedForDimensions: ["environment"],
  };
}

/** Distinkte miljøkilder som faktisk inngår i et sett ingrediensbevis (for attribusjon). */
function distinctEnvironmentSources(evidence: readonly EvidenceItem[]): SourceLike[] {
  const seen = new Set<string>();
  const out: SourceLike[] = [];
  for (const ev of evidence) {
    if (ev.dimension !== "environment" || !ev.source) continue;
    const key = ev.source.sourceRecordId ?? ev.source.title;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(toEnvironmentSourceLike(ev.source));
  }
  return out;
}

/**
 * Én faktabasert næringsrad med RÅ per-porsjon-mengde (ikke formatert). Mengden gjelder oppskriftens
 * egen energi; klienten skalerer den med kcal-målet og formaterer etter `unit`.
 */
export interface NutritionAmountRow {
  label: string;
  /** Per-porsjon-mengde ved oppskriftens egen energi (uskalert). */
  amountPerServing: number;
  /**
   * Mengde per 100 g av retten (rettens iboende sammensetning, uavhengig av porsjonsvalg/kcal-mål).
   * = total mengde i retten / total løst masse × 100. Brukes av «Per 100 g»-visningen (ADR 0102).
   */
  amountPer100g: number;
  /** Enhet/formatering: energi (kcal), masse (gram) eller mikronæring (mg/µg). */
  unit: "kcal" | "g" | "mg" | "µg";
  /** Kildenøkkelen radens verdi summeres fra (for å koble til per-linje-bidrag ved avrunding). */
  sourceUnit: NutrientUnit | EnergyUnit | MicronutrientUnit;
  indent?: boolean;
  /**
   * True når radens tall er en DELSUM (ikke alle masse-løste linjer hadde bevis for stoffet). Brukes
   * for mikronæring, som bevisst ikke påvirker `nutritionComplete`/dekningsmerket – så undertall må
   * merkes på selve raden i stedet.
   */
  partial?: boolean;
}

/** Én faktabasert miljørad med RÅ per-porsjon-mengde (skaleres/formateres på klienten). */
export interface EnvironmentAmountRow {
  label: string;
  /** Per-porsjon-mengde ved oppskriftens egen energi (uskalert). */
  amountPerServing: number;
  unit: EnvironmentUnit;
  /** Delsum: noen linjer mangler tall for denne indikatoren (og er ikke «ikke aktuelt»). */
  partial: boolean;
}

/** Rekkefølge + norske etiketter for næringsradene (energi rapporteres separat først). */
const NUTRIENT_ROW_ORDER: { unit: NutrientUnit; label: string; indent?: boolean }[] = [
  { unit: "g_protein", label: "Protein" },
  { unit: "g_fat", label: "Fett" },
  { unit: "g_saturated_fat", label: "Mettet fett", indent: true },
  { unit: "g_carbohydrate", label: "Karbohydrat" },
  { unit: "g_sugar", label: "Sukkerarter", indent: true },
  { unit: "g_fiber", label: "Kostfiber" },
  { unit: "g_salt", label: "Salt" },
];

/**
 * Rekkefølge + norske etiketter for mikronæringsradene (mg/µg, ADR 0100). Speiler etikettene på
 * ingrediensdetaljsiden. Vises etter makroene, og bare for stoff oppskriften faktisk har bevis for.
 */
const MICRONUTRIENT_ROW_ORDER: { unit: MicronutrientUnit; label: string }[] = [
  { unit: "mg_iron", label: "Jern" },
  { unit: "mg_zinc", label: "Sink" },
  { unit: "mg_calcium", label: "Kalsium" },
  { unit: "mg_magnesium", label: "Magnesium" },
  { unit: "mg_potassium", label: "Kalium" },
  { unit: "µg_folate", label: "Folat" },
  { unit: "µg_b12", label: "Vitamin B12" },
  { unit: "µg_vitamin_d", label: "Vitamin D" },
  { unit: "mg_vitamin_c", label: "Vitamin C" },
  { unit: "mg_vitamin_e", label: "Vitamin E" },
  { unit: "µg_vitamin_a_re", label: "Vitamin A" },
  { unit: "µg_iodine", label: "Jod" },
  { unit: "µg_selenium", label: "Selen" },
];

/** Bygde rader + om de VISTE radene er fullstendige (alle masse-løste linjer dekket, all masse løst). */
interface BuiltRows<Row> {
  rows: Row[];
  /**
   * True når de VISTE radene dekker hele oppskriften: all masse er løst OG hver viste indikator har
   * bevis for alle masse-løste linjer. Bevisst basert på det som faktisk vises – ikke på indikatorer
   * vi aldri viser (f.eks. vann lagres som `l_water_scarcity`, ikke `l_water`), så «delsum»-forbeholdet
   * stemmer med tallene på skjermen.
   */
  complete: boolean;
}

/**
 * Bygger faktabaserte per-porsjon-næringsrader fra `estimateRecipeNutrientsPerServing`. Tar bare med
 * næringsstoff som faktisk har bevis (resten utelates), og energien (kcal) øverst. Mengdene er rå
 * (uskalert) – klienten skalerer dem med kcal-målet. `null` når ingen tall kunne beregnes.
 *
 * `energyKcalFactor` justerer KUN energiraden (kcal): ved delvis (men tilstrekkelig) energidekning er
 * skaleringsgrunnlaget oppjustert (energyBaseForScaling), og den viste energien må følge samme faktor
 * så et kcal-mål og det viste kcal-tallet ikke spriker (Codex P2). Faktor 1 (full dekning) er no-op.
 */
export function buildNutritionRows(
  nutrients: RecipeNutrientsPerServing,
  energyKcalFactor = 1,
): BuiltRows<NutritionAmountRow> | null {
  const rows: NutritionAmountRow[] = [];
  let displayedComplete = true;
  // Faktor fra per-porsjon-mengde til per-100-g-av-retten: (per porsjon × porsjoner) = total mengde
  // i retten; del på total løst masse og × 100. Rettens iboende sammensetning (uavhengig av antall
  // porsjoner / kcal-mål). 0 når ingen masse er løst (da finnes uansett ingen rader å vise).
  const per100gFactor =
    nutrients.totalResolvedMassGrams > 0
      ? (nutrients.servings * 100) / nutrients.totalResolvedMassGrams
      : 0;
  const kcal = nutrients.energyPerServing.kcal;
  if (kcal) {
    rows.push({
      label: "Energi",
      amountPerServing: kcal.amountPerServing * energyKcalFactor,
      amountPer100g: kcal.amountPerServing * per100gFactor * energyKcalFactor,
      unit: "kcal",
      sourceUnit: "kcal",
    });
    if (!kcal.complete) displayedComplete = false;
  }
  for (const def of NUTRIENT_ROW_ORDER) {
    const entry = nutrients.nutrientsPerServing[def.unit];
    if (!entry) continue;
    rows.push({
      label: def.label,
      amountPerServing: entry.gramsPerServing,
      amountPer100g: entry.gramsPerServing * per100gFactor,
      unit: "g",
      sourceUnit: def.unit,
      indent: def.indent,
    });
    if (!entry.complete) displayedComplete = false;
  }
  // Mikronæring (mg/µg) etter makroene. Supplerende: tas med når bevis finnes, men fravær/delsum
  // påvirker ikke `displayedComplete` (mikronæring er sparsomt dekket per ingrediens, ADR 0100).
  for (const def of MICRONUTRIENT_ROW_ORDER) {
    const entry = nutrients.micronutrientsPerServing[def.unit];
    if (!entry) continue;
    rows.push({
      label: def.label,
      amountPerServing: entry.amountPerServing,
      amountPer100g: entry.amountPerServing * per100gFactor,
      unit: entry.physicalUnit,
      sourceUnit: def.unit,
      partial: !entry.complete,
    });
  }
  if (rows.length === 0) return null;
  return { rows, complete: nutrients.massComplete && displayedComplete };
}

/** Rekkefølge + norske etiketter for miljøindikatorene per porsjon. */
const ENVIRONMENT_ROW_ORDER: { unit: EnvironmentUnit; label: string }[] = [
  { unit: "kg_co2e", label: "Klimagassutslipp" },
  { unit: "l_water", label: "Vannforbruk" },
  { unit: "m2_land", label: "Arealbruk" },
];

/**
 * Ingrediensene der miljø er «ikke aktuelt»: de godkjente merkene i databasen (ADR 0178, #884) og
 * navneregelen for salt, vann og tørket krydder (regel a76136bb; ADR 20261214-0rc7). De bidrar 0 og gjør
 * ikke klimasummen til et minstemål.
 */
function environmentNotApplicableIds(
  ingredientsById: ReadonlyMap<string, Ingredient>,
  closedGaps: ReadonlySet<string>,
): Set<string> {
  const ids = closedGapIngredientIds(closedGaps, "environment");
  for (const [id, ingredient] of ingredientsById) {
    if (isEnvironmentNotApplicable(ingredient.canonicalName)) ids.add(id);
  }
  return ids;
}

/**
 * Bygger faktabaserte per-porsjon-miljørader fra `estimateRecipeEnvironmentPerServing`. Tar bare med
 * indikatorer som faktisk har bevis. Mengdene er rå (uskalert). `null` når ingen tall kunne beregnes.
 */
function buildEnvironmentRows(
  environment: RecipeEnvironmentPerServing,
): BuiltRows<EnvironmentAmountRow> | null {
  const rows: EnvironmentAmountRow[] = [];
  for (const def of ENVIRONMENT_ROW_ORDER) {
    const entry = environment.environmentPerServing[def.unit];
    if (!entry) continue;
    rows.push({
      label: def.label,
      amountPerServing: entry.amountPerServing,
      unit: def.unit,
      partial: !(environment.massComplete && entry.complete),
    });
  }
  if (rows.length === 0) return null;
  // Klimatallet er hovedtallet (fasiten og minstemål-merknaden gjelder det). Andre indikatorer kan
  // mangle for enkeltkilder (AGRIBALYSE har ikke arealbruk) og merkes per rad i stedet.
  const climate = rows.find((row) => row.unit === "kg_co2e");
  return { rows, complete: climate !== undefined && !climate.partial };
}

/**
 * Per ingredienslinje (i oppskriftens rekkefølge): linjens BASE-bidrag til hvert faktatall (hele
 * oppskriften ved dens egen base). Klienten bruker dette + linjens avrundingsforhold til å beregne
 * per-porsjon-kortene fra de AVRUNDEDE mengdene brukeren faktisk måler opp.
 */
export interface IngredientContribution {
  ingredientId: string;
  name: string;
  /** Vekten man kjøper (gram) ved oppskriftens base (for visning i prisoppdelingen). */
  grams?: number;
  /** Vekten som spises og tallene regnes av (gram): uten bein, skall og lake, og bare paneringen som fester seg. */
  eatenGrams?: number;
  /** Base-bidrag per nærings-/energi-/mikronæringsenhet (gram el. mg/µg, hele oppskriften). */
  nutrients: Partial<Record<NutrientUnit | EnergyUnit | MicronutrientUnit, number>>;
  /** Base-bidrag per miljøindikator (indikatorens enhet, hele oppskriften). */
  environment: Partial<Record<EnvironmentUnit, number>>;
  /** Base-bidrag til kr (hele oppskriften) – hovedtall og typisk lav/høy. */
  priceCentralNok?: number;
  priceLowNok?: number;
  priceHighNok?: number;
  /** Prisen kunne ikke rettes for skall, stein o.l. (issue #645). */
  priceUncorrected?: true;
  /** Satt når prisen er anslått fra en gammel butikkpris: når den (eldste) butikkprisen gjaldt (ISO). */
  priceEstimatedFrom?: string;
}

/** Hva som skjer med væsken i boksen, og hvor stor del av vekten på linjen som er uten væske (#910). */
function liquidOfLine(
  line: RecipeIngredient,
): Pick<RecipeIngredientView, "liquid" | "drainedFraction"> {
  if (line.edibleWeight?.productEan !== undefined)
    return { liquid: "drained", drainedFraction: line.edibleWeight.fraction };
  const note = line.note ?? "";
  if (/(?<!\p{L})(?:uten væske|hell av|avrent)/iu.test(note)) return { liquid: "drained" };
  return /(?<!\p{L})med væske/iu.test(note) ? { liquid: "used" } : {};
}

/**
 * Det som regnes med av linjen, når det er mindre enn oppskriften oppgir: panering som fester seg (#869), vekt
 * med bein, skall (#868) eller væske (#910), og den tørre vekten av noe målt kokt (#932). Tom for alle andre linjer. `line` må ha andelen fra `buildEffectiveRecipe`.
 */
function edibleView(
  line: RecipeIngredient,
  ingredient: Ingredient | undefined,
  coatingIsSourced: boolean,
): Pick<RecipeIngredientView, "edible" | "coating" | "dryGrams" | "pouredOff"> {
  if (ingredient === undefined) return {};
  if (line.cookingWater?.use === "poured_off") return { pouredOff: true };
  if (cookedFormOfLine(line, ingredient)) {
    return { dryGrams: resolveIngredientMassGrams(line, ingredient).grams };
  }
  if (line.coating !== undefined && isCoatingRole(line.coating.role)) {
    const { grams } = resolveIngredientMassGrams(line, ingredient);
    if (grams === undefined) return {};
    if (!coatingIsSourced) return { coating: { counted: "all_unsourced" } };
    return {
      coating: line.coating.fraction === 1 ? { counted: "all" } : { counted: "part", grams },
    };
  }
  if (lineEdibleWeight(line, ingredient).basis === "edible") return {};
  const { grams } = resolveIngredientMassGrams(line, ingredient);
  if (grams === undefined) return {};
  const without = line.edibleWeight?.productEan
    ? "uten væske"
    : ingredient.category === "kjøtt"
      ? "uten bein"
      : ingredient.category === "fisk_skalldyr"
        ? "uten bein og skall"
        : "renset";
  return { edible: { grams, without } };
}

/**
 * Bygger per-linje-bidrag aligned til `recipe.ingredients`-rekkefølgen, via de samme bevis-oppslagene
 * som de aggregerte estimatene (ingen divergens). Uløste linjer (uten masse/bevis) får tomme bidrag.
 */
function contributionForLine(
  line: RecipeIngredient,
  ingredientsById: ReadonlyMap<string, Ingredient>,
  evidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>,
  prices: PriceExpansion,
  energyKcalFactor = 1,
): IngredientContribution {
  const ingredient = ingredientsById.get(line.ingredientId);
  const evidence = evidenceByIngredientId.get(line.ingredientId) ?? [];
  const contribution: IngredientContribution = {
    ingredientId: line.ingredientId,
    name: ingredient?.canonicalName ?? line.ingredientId,
    nutrients: {},
    environment: {},
  };
  if (!ingredient) return contribution;
  // Vekten i prisoppdelingen er det man kjøper. Av panering spises bare det som fester seg (#869).
  const bought = resolveIngredientMassGrams(withoutCoating(line), ingredient).grams;
  if (bought === undefined) return contribution;
  contribution.grams = bought;
  const eaten = resolveIngredientMassGrams(line, ingredient).grams;
  contribution.eatenGrams = eaten;
  for (const unit of [...ENERGY_UNITS, ...NUTRIENT_UNITS, ...REPORTED_MICRONUTRIENT_UNITS]) {
    const value = findNutrientValue(evidence, line.ingredientId, unit);
    if (value === undefined || eaten === undefined) continue;
    const contrib = (eaten / 100) * value;
    // Bare kcal oppjusteres (samme faktor som energiraden/skaleringsgrunnlaget); øvrige stoff er rå.
    contribution.nutrients[unit] = unit === "kcal" ? contrib * energyKcalFactor : contrib;
  }
  for (const unit of ENVIRONMENT_UNITS) {
    const perGram = findEnvironmentPerGram(evidence, line.ingredientId, unit);
    if (perGram !== undefined && eaten !== undefined) {
      contribution.environment[unit] = eaten * perGram;
    }
  }
  const price = estimateLinePrice({
    line,
    grams: bought,
    ingredient,
    evidence,
    price: prices.observationByIngredientId.get(line.ingredientId),
    soldFractionByFoodId: soldEdibleFractionByFoodId,
  });
  if (price !== undefined) {
    contribution.priceCentralNok = price.centralNok;
    contribution.priceLowNok = price.lowNok;
    contribution.priceHighNok = price.highNok;
    if (price.gap) contribution.priceUncorrected = true;
    const adjustment = prices.adjustmentByIngredientId.get(line.ingredientId);
    if (adjustment?.kind === "adjusted") contribution.priceEstimatedFrom = adjustment.priceDate;
  }
  return contribution;
}

/**
 * Bygger per-linje-bidrag aligned til den OPPRINNELIGE `recipe.ingredients`-rekkefølgen (ADR 0120).
 * Underoppskrift-linjer (`subRecipeId`) får ikke et tomt bidrag: i stedet aggregeres bidragene fra
 * underoppskriftens utflatede råvarer (massevektet, fra `effectiveRecipe`) inn i foreldrelinjens
 * bidrag, via `lineOrigins`. Slik beholder visningens per-porsjon-summer (som summerer bidragene
 * indeks-justert mot `lineRatios`) underoppskriftens nærings-/miljø-/prisbidrag i stedet for å droppe
 * det (Codex P2). Uten underoppskrift-linjer er resultatet identisk med per-linje-bidragene som før.
 */
function buildIngredientContributions(
  recipe: Recipe,
  effectiveRecipe: Recipe,
  lineOrigins: readonly number[],
  ingredientsById: ReadonlyMap<string, Ingredient>,
  evidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>,
  prices: PriceExpansion,
  energyKcalFactor = 1,
): IngredientContribution[] {
  const aligned: IngredientContribution[] = recipe.ingredients.map((line) => {
    const ingredient = ingredientsById.get(line.ingredientId);
    return {
      ingredientId: line.ingredientId,
      name: ingredient?.canonicalName ?? line.ingredientId,
      nutrients: {},
      environment: {},
    };
  });
  effectiveRecipe.ingredients.forEach((effLine, k) => {
    const originIndex = lineOrigins[k] ?? k;
    const target = aligned[originIndex];
    if (!target) return;
    const c = contributionForLine(
      effLine,
      ingredientsById,
      evidenceByIngredientId,
      prices,
      energyKcalFactor,
    );
    if (c.grams !== undefined) target.grams = (target.grams ?? 0) + c.grams;
    if (c.eatenGrams !== undefined) target.eatenGrams = (target.eatenGrams ?? 0) + c.eatenGrams;
    for (const [unit, value] of Object.entries(c.nutrients)) {
      const u = unit as NutrientUnit | EnergyUnit | MicronutrientUnit;
      if (value !== undefined) target.nutrients[u] = (target.nutrients[u] ?? 0) + value;
    }
    for (const [unit, value] of Object.entries(c.environment)) {
      const u = unit as EnvironmentUnit;
      if (value !== undefined) target.environment[u] = (target.environment[u] ?? 0) + value;
    }
    if (c.priceCentralNok !== undefined)
      target.priceCentralNok = (target.priceCentralNok ?? 0) + c.priceCentralNok;
    if (c.priceLowNok !== undefined) target.priceLowNok = (target.priceLowNok ?? 0) + c.priceLowNok;
    if (c.priceHighNok !== undefined)
      target.priceHighNok = (target.priceHighNok ?? 0) + c.priceHighNok;
    if (c.priceUncorrected) target.priceUncorrected = true;
    target.priceEstimatedFrom = earliestIsoDate(target.priceEstimatedFrom, c.priceEstimatedFrom);
  });
  return aligned;
}

/* Felles, serialiserbar visningsmodell for oppskrifter. Bygges server-side fra de
   validerte dataene + skåringsfunksjonene, og sendes til klientskjermene. */

export interface RecipeIngredientView {
  ingredientId: string;
  /** Utelatt (sammen med enheten) for linjer med uspesifisert mengde (ADR 0054). */
  displayQuantity?: number;
  /** Nedre verdi når kilden oppgir et intervall. Alt regnes med `displayQuantity` (høyeste verdi). */
  displayQuantityMin?: number;
  displayUnit?: DisplayUnit;
  /** Uspesifisert mengde: linjen vises uten mengde og porsjonsskaleres ikke (ADR 0054). */
  unspecifiedQuantity?: true;
  /** Seksjon i ingredienslisten, f.eks. «Tomatsaus» (ADR 0054). */
  section?: string;
  /** Telt delenhet for en stk-linje, f.eks. «fedd»/«skive»/«båt» (ADR 0099). Vises i stedet for «stk». */
  countedUnit?: string;
  /** Tilleggsopplysninger etter navnet på linjen: «eller margarin eller matolje». */
  note?: string;
  optional: boolean;
  name: string;
  /** Det som står på linjen: «kvernet kalvekjøtt», «smør til steking» (`presentIngredientLine`). */
  lineName: string;
  /** Det som står når en linje i volum vises i antall: «squash, hakket». */
  countedName?: string;
  /** Navnet på handlelisten: ingrediensen med egenskapene ved varen, «kvernet kalvekjøtt». */
  purchaseName: string;
  /** Satt når mengden er et beregningsanslag, ikke noe man skal måle opp. Teksten sier hva det bygger på. */
  estimateBasis?: string;
  /** Det notatet sier om hvordan tallene er regnet ut. Vises under lista, ikke på linjen. */
  calculationNote?: string;
  /** Anslaget er en porsjon noen skal spise, så det sier også omtrent hvor mye man trenger å kjøpe. */
  estimatedPortion?: true;
  /** Et mål som er lettere å bruke enn vekten, når kilden oppgir det. */
  practicalMeasure?: PracticalMeasure;
  /** Mengden er kildens egen, i metriske mål, og avrundes ikke slik en omregnet mengde gjør. */
  isMetricInSource?: true;
  slug?: string;
  gramPerPiece?: number;
  /** Kildebelagte standardvekter per telt delenhet (g per fedd/skive/båt, ADR 0123) – delenhet↔g-veksling. */
  gramPerCountedUnit?: Record<string, number>;
  /** Tetthet (g/ml) på ingrediensnivå – muliggjør masse↔volum-hintet i lista (Fase 6). */
  densityGramPerMl?: number;
  /**
   * Linjens egen kanoniske masse i gram, når den er oppgitt direkte (canonicalUnit «g»). Brukes til
   * «~X g»-hintet for telte enheter, så det matcher massen skåringen bruker – særlig telte delenheter
   * («2 fedd» ≈ 6 g), der standardvekt per hel vare (`gramPerPiece`) ville vært feil (ADR 0099).
   */
  canonicalGrams?: number;
  /**
   * Linjens egen kanoniske VOLUM i ml, når den er oppgitt direkte (canonicalUnit «ml») – f.eks. en
   * `stk`-linje som bærer kanonisk volum. Massen utledes da som ml × tetthet (samme som skåringen,
   * `mass.ts`), så enhetsvekslingen ikke faller tilbake på hel-vare-vekten (`gramPerPiece`). Codex P2.
   */
  canonicalMl?: number;
  category: IngredientCategory;
  /** Hvordan mengden kan justeres når retten skaleres (#998). */
  quantityRule: LineQuantityRule;
  /** Om væsken i boksen brukes eller helles av. Utelatt når varen ikke ligger i væske. */
  liquid?: "used" | "drained";
  /** Andelen av vekten på linjen som er uten væske. Utelatt når vekten alt er det. */
  drainedFraction?: number;
  /**
   * Satt når vekten på linjen er med bein, skall (#868) eller væske (#910): det som spises, i gram ved oppskriftens base,
   * og hva som er trukket fra. Næring og klima er regnet av dette.
   */
  edible?: { grams: number; without: string };
  /** Kokevann som helles av, og derfor ikke er regnet med (#1121). */
  pouredOff?: true;
  /** Satt når varen er målt ferdig kokt (#932): vekten tørr, i gram ved oppskriftens base. Tallene er regnet av den. */
  dryGrams?: number;
  /**
   * Satt på mel, strø og det som er blandet i melet, når maten paneres (#869). `part`: bare `grams` (ved
   * oppskriftens base) fester seg. `all`: alt fester seg. `all_unsourced`: vi har ingen kilde for denne maten,
   * så alt er regnet med, også det som blir igjen. Prisen gjelder alltid alt.
   */
  coating?: { counted: "part"; grams: number } | { counted: "all" | "all_unsourced" };
  /**
   * Underoppskrift-sammensetning (ADR 0120): satt når linjen egentlig er en sammensatt rett
   * (`subRecipeId`). Viser at retten «inneholder underoppskrift X» og hvilke råvarer den flater ut til
   * (massevektet i skåringen). `components` er de masse-løste råvarene med gram ved oppskriftens base.
   */
  subRecipe?: {
    recipeId: string;
    title: string;
    components: { ingredientId: string; name: string; grams: number }[];
  };
  /**
   * Linjenivå-substitusjoner (ADR 0124): konkrete erstatnings-alternativer for nettopp denne linjen,
   * med oppslåtte navn + valgfri kontekst. Satt når oppskriften har substitusjoner for linjen
   * (no-op ellers). `isExampleData` styrer en tydelig «eksempel»-merking i visningen.
   */
  substitutions?: LineSubstitutionView;
  /**
   * Anvendt GLOBAL bytte-preferanse (ADR 0045/0146): brukerens eget «bytt alltid X → Y»-valg for
   * denne linjen, med oppslått mål-navn. Satt per forespørsel fra innlogget brukers preferanser
   * (no-op ellers). BRUKERVALG – ikke kildebelagt, og holdt adskilt fra `substitutions` (ADR 0124).
   */
  globalSubstitution?: GlobalSubstitutionView;
}

/** Én linje i prisoppdelingen: ingrediensens bidrag til kr/porsjon (hovedtall + typisk spenn). */
export interface RecipePriceLineView {
  ingredientId: string;
  name: string;
  /** Løst masse (gram) brukt i beregningen. */
  grams: number;
  /** Ingrediensens enhetspris (NOK/kg). */
  nokPerKg: number;
  /** Bidrag til kr per porsjon (NOK) – hovedtall. */
  costPerServingNok: number;
  /** Bidrag til kr per porsjon, lav ende av typisk spenn (lik hovedtallet når bånd mangler). */
  costPerServingLowNok: number;
  /** Bidrag til kr per porsjon, høy ende av typisk spenn. */
  costPerServingHighNok: number;
}

export interface RecipeRatingView {
  average: number;
  count: number;
  distribution: number[];
}

export interface RecipeView extends ServingsInfo {
  id: string;
  slug: string;
  title: string;
  description?: string;
  /** ISO-tidsstempel for sist endring (publisering = siste oppdatering). Vises som «Sist oppdatert». */
  updatedAt: string;
  totalTimeMinutes?: number;
  /** Kontrollerte anslag på tid, vanskelighet og rester. Mangler til de er godkjent for denne versjonen. */
  menuFacts?: RecipeMenuFacts;
  pricePerServingNok?: number;
  /** Typisk kr/porsjon-spenn (lav), aggregert fra ingrediensenes bånd. Kun når et bånd finnes. */
  priceRangeLowNok?: number;
  /** Typisk kr/porsjon-spenn (høy). */
  priceRangeHighNok?: number;
  /** Kr per porsjon til å rangere retter etter: ikke avrundet, og bare når alt med oppgitt mengde har pris. */
  comparablePriceNok?: number;
  /** True hvis ALLE linjer har masse og prisbevis (ellers er kr/porsjon en delsum, et minstemål). */
  priceComplete?: boolean;
  /** Navn på ingrediensene uten pris (tom når alt har pris). */
  priceMissingIngredients: string[];
  /** Navn på ingrediensene der prisen ikke kunne rettes for skall, stein o.l. (issue #645). */
  priceUncorrectedIngredients: string[];
  /** Navn på ingrediensene der prisen er anslått fra en gammel butikkpris og SSBs prisindeks. */
  priceEstimatedIngredients: string[];
  /** Navn på ingrediensene der prisen kan være utdatert, men ikke kan justeres. */
  priceUnadjustedIngredients: string[];
  /** Forklarbar per-ingrediens-oppdeling av kr/porsjon-estimatet (med produkt/butikk-proveniens). */
  priceBreakdown?: RecipePriceLineView[];
  tags: string[];
  /** Måltid, serveringsrolle og rettstype (#825). */
  categories?: RecipeCategories;
  ingredients: RecipeIngredientView[];
  /** Utdrag av notater og steg der tallene ikke følger porsjonene (`data/quantities/recipes.json`). */
  fixedAmounts?: readonly string[];
  /**
   * Alle varene i retten, også dem i en underoppskrift og dem uten mengde. Brukes når noen vil unngå en vare,
   * så den aldri skjules av at den ligger i en underoppskrift.
   */
  allIngredients: { id: string; name: string; category: IngredientCategory }[];
  equipment: string[];
  preparationSteps: string[];
  cookingSteps: string[];
  steps: string[];
  /** Fremgangsmåten som ren tekst, fra de veiledede stegene når de finnes (`recipeInstructionTexts`). */
  instructions: string[];
  source: SourceLike;
  /** Hva som er endret fra kilden, og hvorfor. Tom når oppskriften følger den. */
  adaptationNotes: AdaptationNote[];
  /** Kildene bak prisen. Tom når retten ikke har pris. */
  priceSources: SourceLike[];
  dietChips: RecipeCardChip[];
  /** Kostmerket når det er sikkert, ellers null. */
  diet: RecipeDiet | null;
  /** Er alle varene kjent, også i underoppskriftene? Hvis ikke, kan vi ikke bekrefte at noe mangler. */
  ingredientsKnown: boolean;
  /** Forbehold for varer med usikkert innhold: «Vegansk hvis loff er uten melk og egg» (#714). */
  dietCondition: string | null;
  /** Allergenene i retten, også fra underoppskrifter: sikre, varierende og ukjente (#722). */
  allergens: RecipeAllergens;
  rating?: RecipeRatingView;
  scores: Score[];
  /** Faktabaserte per-porsjon-næringsrader med rå mengder (kun der vi har kildebelagte tall). */
  nutritionRows: NutritionAmountRow[] | null;
  /** Kildene til næringstallene i ingrediensene som er regnet med. */
  nutritionSources: SourceLike[];
  /** True når alle masse-løste linjer hadde komplette kjerne-næringstall (ellers delsum). */
  nutritionComplete: boolean;
  /** Faktabaserte per-porsjon-miljørader med rå mengder (kun der vi har kildebelagte tall). */
  environmentRows: EnvironmentAmountRow[] | null;
  /**
   * True når klimatallet er komplett: alle linjer har klimatall eller er «ikke aktuelt» (ADR
   * 20261214-0rc7). Ellers er det et minstemål. Andre indikatorer merkes per rad (`partial`).
   */
  environmentComplete: boolean;
  /** Navn på ingrediensene klimatallet mangler (#750). */
  climateMissingIngredients: string[];
  /** Kilder for miljøskåren (attribution-krav når miljøbevis er i bruk; kan være flere). */
  environmentSources: SourceLike[];
  /** Navn på ingredienser som ikke er med i skårene, fordi mengden ikke kan regnes om til gram (#582). */
  weightMissingIngredients: string[];
  /** Urter og krydder oppgitt i blader, kvister eller tråder er ikke med i skårene, og hvorfor (#957, #1140). */
  uncountedIngredients: { names: string[]; reason: string }[];
  /** Ingrediensene der vekten i oppskriften er lånt fra en lignende matvare (regel 64783367, #723). */
  weightStandIns: { name: string; from: string }[];
  /** Ingrediensene uten velferdsdata som skåren er regnet uten eller har lånt skår for (#756). */
  welfareGapIngredientIds: string[];
  energyLabel: string | null;
  /**
   * Oppskriftens naturlige energiinnhold (kcal) per porsjon, beregnet fra Matvaretabellen-bevis.
   * Satt når energien er TILSTREKKELIG dekket (≥ 90 % masse- OG energidekning, Fase 8), slik at den
   * kan brukes til å skalere ingredienslisten mot et ønsket kcal-mål per porsjon. Ved delvis dekning
   * er tallet justert opp til et anslag (`energyPerServingKcalIsEstimate = true`). `null` ellers.
   */
  energyPerServingKcal: number | null;
  /**
   * True når `energyPerServingKcal` er et ANSLAG (energien var ikke 100 % kildebelagt, men over
   * terskelen). UI markerer da kcal-målet med «~» + fotnote, som avrundings-fotnoten.
   */
  energyPerServingKcalIsEstimate: boolean;
  /** Hva et kcal-mål gjelder for retten. `null` når for lite av energien er kjent. */
  personalPortion: PersonalPortion | null;
  /**
   * Per-linje-bidrag (rekkefølge = `ingredients`) til hvert faktatall ved oppskriftens base. Lar
   * detaljsiden re-beregne per-porsjon-kortene fra de AVRUNDEDE ingrediensmengdene brukeren måler opp.
   */
  ingredientContributions: IngredientContribution[];
  /** Måltidet med standardtilbehøret. Mangler når retten ikke har noe. Brukes når hele måltider sammenlignes. */
  wholeMeal?: WholeMealView;
}

/** Etikettene for kostmerket. Regelen bak merket er `recipeDietOf` i domenepakken. */
const DIET_LABELS_NB: Record<RecipeDiet, string> = {
  vegansk: "Vegansk",
  vegetarisk: "Vegetarisk",
};

const SOURCE_TYPE_FALLBACK: SourceType = "manual_entry";

/**
 * Ingrediens-oppslag (id → ingrediens) for navn/kategori/standardvekt i visningen: Matvaretabellen-
 * korpuset + pipeline-ingrediens-utkastene (f.eks. `ing-vann`), slik at oppskrifter som refererer et
 * pipeline-opprettet utkast viser navnet (ikke den rå id-en). Korpuset vinner ved id-kollisjon.
 */
const mvtIngredientById = new Map<string, Ingredient>(
  matvaretabellenImport.ingredients.map((ingredient) => [ingredient.id, ingredient]),
);
for (const draft of loadPipelineReference().ingredientDrafts) {
  if (!mvtIngredientById.has(draft.id)) mvtIngredientById.set(draft.id, draft);
}

/**
 * Uten et oppslag blir en linje koblet til en underoppskrift (ADR 0120) ikke flatet ut. Kallere som viser tall
 * til noen, sender inn oppskriftene de bruker: databasens på nettstedet, fil-køens i forhåndsvisningene.
 */
const NO_RECIPES: ReadonlyMap<string, Recipe> = new Map();

/** Delt tomt bevis-kart (default for `extraEvidenceByIngredientId`, ADR 0149) – aldri mutert. */
const EMPTY_EVIDENCE_MAP: ReadonlyMap<string, EvidenceItem[]> = new Map();

/**
 * Kanonisk navn for en ingrediens-id (Matvaretabellen-korpuset + pipeline-utkastene). Faller tilbake til
 * id-en for ukjente ingredienser. Brukes bl.a. av effekt-forhåndsvisningen (ADR 0149) til lesbare linjer.
 */
export function ingredientNameById(ingredientId: string): string {
  return importedIngredientById(ingredientId)?.canonicalName ?? ingredientId;
}

/** Ingrediensen slik den ble importert, uten redaktørens navn og kategori. */
export function importedIngredientById(ingredientId: string): Ingredient | undefined {
  return mvtIngredientById.get(ingredientId);
}

/**
 * Miljøbevisene og de admin-innlagte bevisene (enter_data, ADR 0113) per ingrediens-id, bare fra filene.
 * `publishedRecipeViews()` sender inn DB-bevisene foran filene per forespørsel.
 */
const SEED_ADMIN_EVIDENCE: AdminEvidenceExpansion = appAdminEvidenceExpansion([]);

/** Helse-bevis (Matvaretabellen) per ingrediens-id, for skåring i visningen. */
const mvtHealthEvidenceByIngredientId = new Map<string, EvidenceItem[]>();
for (const item of matvaretabellenImport.evidence as EvidenceItem[]) {
  if (item.subjectType !== "ingredient" || item.dimension !== "health" || !item.subjectId) continue;
  const list = mvtHealthEvidenceByIngredientId.get(item.subjectId) ?? [];
  list.push(item);
  mvtHealthEvidenceByIngredientId.set(item.subjectId, list);
}

// Deklarativt datalån (ADR 0130/0131): låntaker-ingrediensene (limesaft, kajennepepper …) som selv
// mangler tetthet får den LÅNT, så masselaget får riktige gram. `mvtIngredientById` holdes som RENT
// korpus; den lånte tettheten legges på i en avledet kart-variant PER datalån-utvidelse (seed eller
// DB∪seed), så oppskriftsskåringen kan reflektere admin-innlagte DB-lån per forespørsel (slice 4b).

/** Korpus med SEED-lånt tetthet (standard/raskt). Speiler den tidligere in-place-mutasjonen. */
const seedDensityIngredientById: ReadonlyMap<string, Ingredient> = (() => {
  const map = new Map(mvtIngredientById);
  for (const [id, ingredient] of map) {
    const withDensity = SEED_BORROW_EXPANSION.applyBorrowedDensity(ingredient);
    if (withDensity !== ingredient) map.set(id, withDensity);
  }
  return map;
})();

// Avledede korpus-kart per datalån-utvidelse, memoisert på utvidelses-referansen (én korpus-kopi per
// utvidelse, ikke per oppskrift). Seed-utvidelsen bruker det forhåndsbygde kartet over.
const ingredientByIdCache = new WeakMap<BorrowExpansion, ReadonlyMap<string, Ingredient>>();
function ingredientsWithBorrowedMass(expansion: BorrowExpansion): ReadonlyMap<string, Ingredient> {
  if (expansion === SEED_BORROW_EXPANSION) return seedDensityIngredientById;
  const cached = ingredientByIdCache.get(expansion);
  if (cached) return cached;
  const map = new Map(mvtIngredientById);
  // Lånt tetthet og standardvekt fra lagrede Matvaretabellen-rader (ADR 0131/0185/0190), bare der
  // ingrediensen selv mangler dem.
  const ids = new Set([
    ...expansion.borrowedDensityByIngredientId.keys(),
    ...expansion.snapshotPieceWeightsByIngredientId.keys(),
    ...expansion.edibleFractionByIngredientId.keys(),
  ]);
  for (const id of ids) {
    const ingredient = map.get(id);
    if (ingredient) map.set(id, expansion.applyBorrowedDensity(ingredient));
  }
  ingredientByIdCache.set(expansion, map);
  return map;
}

/** Redaktørens navn og kategori per ingrediens-id (#608). */
export type DisplayOverrides = ReadonlyMap<string, IngredientDisplayOverride>;
const NO_DISPLAY_OVERRIDES: DisplayOverrides = new Map();

/** Ingen datahull er avklart som «ikke aktuelt». */
const NO_CLOSED_GAPS: ReadonlySet<string> = new Set();

/**
 * Ingrediensene oppskriftene skåres og vises med: korpuset og utkastene med lånt masse, og redaktørens
 * navn og kategori oppå (samme kategori som hullene, agent-API-et og ingredienssiden bruker).
 */
export function ingredientByIdFor(
  expansion: BorrowExpansion,
  overrides: DisplayOverrides = NO_DISPLAY_OVERRIDES,
): ReadonlyMap<string, Ingredient> {
  const base = ingredientsWithBorrowedMass(expansion);
  if (overrides.size === 0) return base;
  const map = new Map(base);
  for (const [id, override] of overrides) {
    const ingredient = base.get(id);
    if (ingredient) map.set(id, applyIngredientDisplayOverride(ingredient, override));
  }
  return map;
}

/** Innholdssignatur av overleggene (for cache-nøkler), uavhengig av rekkefølgen. */
function displayOverridesSignature(overrides: DisplayOverrides): string {
  return [...overrides.values()]
    .map((o) => JSON.stringify([o.ingredientId, o.displayName ?? null, o.category ?? null]))
    .sort()
    .join("|");
}

/**
 * Plukker de beregnede rett-skårene ut som flat liste for visning. Skårer uten reell vurdering vises
 * IKKE (de skal fremstå som «ikke vurdert»): dyrevelferd må være VURDERT (ADR 0175, #756), og etikk må ha confidence > 0 (etikkens evidenceIds er tom by design – bevisene
 * ligger hos delskårene, så confidence er riktig gate der). En uvurdert dyrevelferd (animalsk uten
 * vekt eller kalorier) gir `assessed: false` og holdes utenfor – ingen tallverdi vises.
 */
function scoresFromRecipeResult(result: RecipeScoresV2Result): Score[] {
  const scores: Score[] = [];
  if (result.health) scores.push(result.health);
  if (result.environment) scores.push(result.environment);
  if (result.welfare.assessed) scores.push(result.welfare.score);
  if (result.ethics && result.ethics.confidence > 0) scores.push(result.ethics);
  return scores;
}

/** Avledede tilstandsmerker (chips) for en oppskrift, basert på tilgjengelig data. */
export function deriveLabels(view: RecipeView): RecipeCardChip[] {
  const cardScores = ["health", "environment", "price", "ethics"].map((dimension) =>
    scoreState(view.scores.find((s) => s.dimension === dimension)),
  );
  const allUnscored = cardScores.every((s) => s.kind === "unscored");
  if (allUnscored && !view.nutritionRows) {
    return [{ kind: "missing", icon: "missing", label: "Ikke vurdert ennå" }];
  }
  const labels: RecipeCardChip[] = [];
  const anyPrelim = cardScores.some((s) => s.kind === "preliminary");
  if (anyPrelim) labels.push({ kind: "warn", icon: "info", label: "Delvis beregnet" });
  const envState = scoreState(view.scores.find((s) => s.dimension === "environment"));
  if (envState.kind !== "scored")
    labels.push({ kind: "missing", icon: "leaf", label: "Mangler miljødata" });
  return labels;
}

function toSourceLike(source: {
  sourceRecordId?: string;
  title: string;
  sourceType?: string;
  notes?: string;
}): SourceLike {
  return {
    id: source.sourceRecordId,
    title: source.title,
    sourceType: source.sourceType ?? SOURCE_TYPE_FALLBACK,
    notes: source.notes,
  };
}

/**
 * Linjene i en oppskrift der mengden ikke kan regnes om til gram (ukjent vekt per stykk eller tetthet),
 * målt med samme ingrediensdata som skåringen (inkl. lånt tetthet, ADR 0131). Bevisst mengdeløse linjer
 * («etter smak», ADR 0184) er utelatt: de skal ikke ha en mengde. Brukes av publiseringsklar (ADR 0190).
 */
export function recipeUnresolvedWeightLines(
  recipe: Recipe,
  borrowExpansion: BorrowExpansion = SEED_BORROW_EXPANSION,
  // Oppskrift-oppslag for underoppskrifter (ADR 0120). Kalleren sender inn de faktiske oppskriftene, så
  // vekten inne i en underoppskrift også sjekkes.
  recipesById: ReadonlyMap<string, Recipe> = NO_RECIPES,
  displayOverrides: DisplayOverrides = NO_DISPLAY_OVERRIDES,
): UnresolvedWeightLine[] {
  const ingredientById = ingredientByIdFor(borrowExpansion, displayOverrides);
  return unresolvedWeightLines(recipe, { recipesById, ingredientsById: ingredientById }).map(
    (line) => {
      const ingredient = ingredientById.get(line.ingredientId);
      return {
        linePosition: line.linePosition,
        ingredientId: line.ingredientId,
        name: ingredient?.canonicalName ?? ingredientNameById(line.ingredientId),
        slug: ingredient?.slug ?? line.ingredientId,
        category: ingredient?.category ?? "annet",
        reason: line.reason,
        ...(line.uncounted ? { uncounted: line.uncounted } : {}),
      };
    },
  );
}

/**
 * De avklarte datahullene som gjelder i oppskriften (`closedGapsForRecipe`, #938), målt med samme ingrediensdata
 * og kategorier som skåringen.
 */
export function recipeClosedGaps(
  recipe: Recipe,
  closedGaps: ReadonlySet<string>,
  borrowExpansion: BorrowExpansion = SEED_BORROW_EXPANSION,
  recipesById: ReadonlyMap<string, Recipe> = NO_RECIPES,
  displayOverrides: DisplayOverrides = NO_DISPLAY_OVERRIDES,
): ReadonlySet<string> {
  const ingredientsById = ingredientByIdFor(borrowExpansion, displayOverrides);
  return closedGapsForRecipe(recipe, closedGaps, { recipesById, ingredientsById });
}

/** Det koblingen til en underoppskrift gir: linjens vekt og råvarene den byttes ut med i skårene. */
export interface SubRecipeLinkPreview {
  title: string;
  grams: number;
  components: { name: string; grams: number }[];
}

const roundedGrams = (grams: number): number => Number(grams.toPrecision(3));

const SUB_RECIPE_PROBLEM_TEXT: Record<
  Exclude<SubRecipeLinkProblem["reason"], "missing_within">,
  string
> = {
  not_found: "Fant ikke oppskriften. Bruk id-en til en publisert oppskrift",
  draft: "Oppskriften er bare et utkast, så den kan ikke brukes som underoppskrift ennå.",
  circular: "Oppskriften viser tilbake til retten selv, så den kan ikke brukes som underoppskrift.",
  no_weight:
    "Vekten av linjen kan ikke regnes ut fra oppskriften: linjen må ha en vekt eller et volum, og det meste av underoppskriften må være oppgitt i volum.",
};

/**
 * Kan linjen kobles til underoppskriften, og hva gir det (#758)? Samme regel og ingrediensdata som
 * skåringen. `problem` sier på norsk hvorfor den ikke kan kobles.
 */
export function previewSubRecipeLink(
  recipe: Recipe,
  linePosition: number,
  subRecipeId: string,
  borrowExpansion: BorrowExpansion,
  recipesById: ReadonlyMap<string, Recipe>,
  displayOverrides: DisplayOverrides = NO_DISPLAY_OVERRIDES,
): SubRecipeLinkPreview | { problem: string } {
  const ingredientsById = ingredientByIdFor(borrowExpansion, displayOverrides);
  const nameOf = (id: string) => ingredientsById.get(id)?.canonicalName ?? ingredientNameById(id);
  const title = recipesById.get(subRecipeId)?.title ?? subRecipeId;
  const link = checkSubRecipeLink(recipe, linePosition, subRecipeId, {
    recipesById,
    ingredientsById,
  });
  if (link.ok) {
    return {
      title,
      grams: roundedGrams(link.grams),
      components: link.components.map(({ ingredientId, grams }) => ({
        name: nameOf(ingredientId),
        grams: roundedGrams(grams),
      })),
    };
  }
  if (link.reason === "missing_within") {
    const names = [...new Set(link.missing.map((item) => `«${nameOf(item.ingredientId)}»`))];
    return {
      problem: `${names.join(", ")} i oppskriften «${title}» mangler vekt. Vekten må på plass der før oppskriften kan brukes som underoppskrift.`,
    };
  }
  if (link.reason === "not_found") {
    const published = [...recipesById.values()].filter((item) => item.status === "published");
    return {
      problem: `${SUB_RECIPE_PROBLEM_TEXT.not_found}: ${published.map((item) => item.id).join(", ")}.`,
    };
  }
  return { problem: SUB_RECIPE_PROBLEM_TEXT[link.reason] };
}

/** En linje med mengde som ikke kan regnes om til gram, og hvorfor (fra masseløsningen). */
export interface UnresolvedWeightLine {
  /** Linjens indeks i oppskriften (foreldrelinjen for en råvare i en underoppskrift). */
  linePosition: number;
  ingredientId: string;
  name: string;
  slug: string;
  category: string;
  /** `missing_canonical_mass` = telt vare uten kjent vekt per stykk; `missing_density` = volum uten tetthet. */
  reason: string;
  /** Telt linje som kan stå uten vekt når en regel gir lov: helt krydder eller urter i blader. */
  uncounted?: UncountedLineKind;
}

/**
 * Visningsmodell for en PUBLISERT pipeline-oppskrift (ADR 0070). Ingredienser slås opp i
 * Matvaretabellen-korpuset; skårene beregnes på nytt med `recipeScoresV2` (ADR 0175) over helse-
 * (Matvaretabellen), miljø- (Poore & Nemecek m.fl.) og dyrevelferdsbevis, nøyaktig som pipelinen gjorde det.
 */
export function pipelineRecipeView(
  recipe: Recipe,
  // Datalån-utvidelsen som skal anvendes (ADR 0131). Default = seed (statiske `recipeViews`/tester);
  // `publishedRecipeViews()` sender inn DB∪seed per forespørsel så admin-lån slår ut i skåringen.
  borrowExpansion: BorrowExpansion = SEED_BORROW_EXPANSION,
  // Oppskrift-oppslag for underoppskrift-utflating (ADR 0120). Default = det statiske korpuset; de live
  // lese-stiene (ADR 0141) sender inn request-settet. Bakoverkompatibelt – eksisterende kallere uendret.
  recipesById: ReadonlyMap<string, Recipe> = NO_RECIPES,
  // Velferdsbevis-kart (DB∪seed, ADR 0131-speil). Default = det statiske seed-kartet (statiske
  // `recipeViews`/tester uendret); `publishedRecipeViews()` sender inn DB∪seed per forespørsel så et
  // admin-innlagt kildedyr slår ut i velferds-/etikkskåren. Velferd følger KILDEDYRET, ikke
  // prosesseringen (ADR 0136) – tallene er fortsatt deterministiske.
  welfareEvidenceByIngredientId: ReadonlyMap<
    string,
    EvidenceItem[]
  > = pipelineWelfareEvidenceByIngredientId,
  // Ekstra bevis per ingrediens-id som skal telle i denne (og bare denne) skåringen – uten å persistere
  // noe (ADR 0149). Brukes av effekt-forhåndsvisningen til å injisere et planlagt `enter_data`-bevis
  // (plan.evidenceToWrite) så et fylt datahull vises som en faktisk skårendring FØR lagring. Default =
  // tomt kart (no-op) – ingen eksisterende kaller påvirkes.
  extraEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]> = EMPTY_EVIDENCE_MAP,
  // Prisgrunnlaget (ADR 0177): gjeldende versjonerte DB-prisrad per ingrediens foran det committede
  // Kassalapp-snapshotet. Default = bare snapshotet (statiske stier/tester); `publishedRecipeViews()`
  // sender inn DB-utvidelsen per forespørsel så en ny agentpris slår ut uten deploy.
  prices: PriceExpansion = SEED_PRICE_EXPANSION,
  // Kildebelagte bevis for ingredienser (ADR 0113/0177): DB-fyllinger foran de committede filbevisene.
  // Default = bare filene; `publishedRecipeViews()` sender inn DB-utvidelsen per forespørsel.
  adminEvidence: AdminEvidenceExpansion = SEED_ADMIN_EVIDENCE,
  // Redaktørens navn og kategori (#608). Default = ingen; `publishedRecipeViews()` sender dem inn per
  // forespørsel.
  displayOverrides: DisplayOverrides = NO_DISPLAY_OVERRIDES,
  // Datahullene som er godkjent som «ikke aktuelt» i databasen (ADR 0178), som `gapDimensionKey`. Linjene
  // bidrar 0 og teller som dekket i energi, klima og pris (#884). Skårene påvirkes ikke.
  closedGaps: ReadonlySet<string> = NO_CLOSED_GAPS,
): RecipeView {
  const ingredientById = ingredientByIdFor(borrowExpansion, displayOverrides);
  // Underoppskrift-utflating (ADR 0120): flat ut først, så ingrediens-/bevis-oppslagene dekker BÅDE
  // foreldrerettens egne linjer OG underoppskriftens råvarer. Uten dette ville en utflatet
  // underoppskrift-ingrediens mangle bevis i web-skåringen. Vanlige oppskrifter er upåvirket (no-op).
  const { effectiveRecipe, lineOrigins } = buildEffectiveRecipe(recipe, {
    recipesById,
    ingredientsById: ingredientById,
  });
  const distinctIds = [...new Set(effectiveRecipe.ingredients.map((line) => line.ingredientId))];
  const ingredientsById = new Map<string, Ingredient>();
  const evidenceByIngredientId = new Map<string, EvidenceItem[]>();
  for (const id of distinctIds) {
    const ingredient = ingredientById.get(id);
    if (ingredient) ingredientsById.set(id, ingredient);
    evidenceByIngredientId.set(id, [
      ...(mvtHealthEvidenceByIngredientId.get(id) ?? []),
      // Dyrevelferdsbevis (wq_*, ADR 0069/0075) – samme kilde som pipelinens skåring bruker. Uten
      // dette fikk animalske oppskrifter (f.eks. lasagne med meieri) aldri velferds-/etikkskår i
      // web-visningen, selv om pipelinen beregnet dem. DB∪seed-kildedyr (ADR 0131-speil) slår ut her
      // når `publishedRecipeViews()` sender inn det per-forespørsel-utvidede kartet.
      ...(welfareEvidenceByIngredientId.get(id) ?? []),
      ...(prices.evidenceByIngredientId.get(id) ?? []),
      // Miljøbevisene og fylte datahull (enter_data, ADR 0113), DB foran filene per måltall (#764).
      ...(adminEvidence.evidenceByIngredientId.get(id) ?? []),
      // Deklarativt datalån (ADR 0130/0131): lånte næringsbevis (seed eller DB∪seed) for ingredienser
      // uten egen næring.
      ...(borrowExpansion.borrowedHealthEvidenceByIngredientId.get(id) ?? []),
      // Forhåndsvisnings-bevis (ADR 0149): planlagt, men ikke-persistert `enter_data`-bevis, kun for
      // denne beregningen. Tomt for alle vanlige kallere.
      ...(extraEvidenceByIngredientId.get(id) ?? []),
    ]);
  }
  const recipeResult = recipeScoresV2({
    recipe,
    ingredientsById,
    evidenceByIngredientId,
    recipesById,
  });
  const unresolvedLines = unresolvedWeightLines(recipe, { recipesById, ingredientsById });
  const unresolvedNames = (uncounted: UncountedLineKind | undefined) => [
    ...new Set(
      unresolvedLines
        .filter((line) => line.uncounted === uncounted)
        .map(
          (line) =>
            ingredientsById.get(line.ingredientId)?.canonicalName ??
            ingredientNameById(line.ingredientId),
        ),
    ),
  ];
  // Telte linjer uten vekt (`uncountedLineKind`) mangler ikke noe.
  const weightMissingIngredients = unresolvedNames(undefined);
  const uncountedIngredients = Object.entries(UNCOUNTED_LINE_REASONS)
    .map(([kind, reason]) => ({ names: unresolvedNames(kind as UncountedLineKind), reason }))
    .filter(({ names }) => names.length > 0);
  const weightStandIns = weightFactsUsed(recipe, { recipesById, ingredientsById }).flatMap(
    ({ ingredientId, fact }) => {
      const own = mvtIngredientById.get(ingredientId);
      const from = own && borrowExpansion.weightStandInFor(own, fact);
      return from === undefined
        ? []
        : [{ name: ingredientsById.get(ingredientId)?.canonicalName ?? own!.canonicalName, from }];
    },
  );
  // Naturlig energi (kcal) per porsjon fra Matvaretabellen-bevisene. Kun når den er fullt dekket –
  // all masse løst OG kcal-bevis (eller «ikke aktuelt») for alle linjer – så den trygt kan brukes til kcal-skalering av
  // ingredienslisten. Ufullstendig grunnlag ville gitt en delsum som ville overdrevet skaleringen.
  const nutrients = estimateRecipeNutrientsPerServing({
    recipe,
    ingredientsById,
    evidenceByIngredientId,
    recipesById,
    notApplicableIngredientIds: closedGapIngredientIds(closedGaps, "nutrition"),
  });
  // Energigrunnlag for kcal-skalering (Fase 8): tillat skalering ved tilstrekkelig (≥ 90 %) dekning,
  // ikke bare 100 %. Ved delsum justeres basen opp for å unngå å overdrive skaleringen, og tallet
  // merkes som anslag (UI viser «~» + fotnote). Under terskelen ⇒ null (ingen kcal-skalering).
  const energyBase = energyBaseForScaling(nutrients);
  const energyPerServingKcal =
    energyBase !== null ? Math.round(energyBase.baseKcalPerServing) : null;
  const energyPerServingKcalIsEstimate = energyBase?.isEstimate ?? false;
  // Hold den VISTE energien (næringspanel + per-linje-bidrag som detaljsiden re-summerer ved
  // skalering) i takt med det oppjusterte skaleringsgrunnlaget. Uten dette ville et kcal-mål skalere
  // mengdene mot den oppjusterte basen, mens kcal-raden ble re-summert fra de RÅ delsum-bidragene –
  // så målet og det viste kcal-tallet spriket, og avvik ble feilaktig tilskrevet avrunding (Codex P2).
  const rawKcalPerServing = nutrients.energyPerServing.kcal?.amountPerServing;
  const energyKcalDisplayFactor =
    energyBase?.isEstimate && rawKcalPerServing !== undefined && rawKcalPerServing > 0
      ? energyBase.baseKcalPerServing / rawKcalPerServing
      : 1;
  // Faktabaserte per-porsjon-nærings- og miljømengder (ikke skårer; ADR 0021). Vises i høyrekolonnen
  // når minst ett kildebelagt tall finnes – ellers viser kortene «mangler».
  const nutrition = buildNutritionRows(nutrients, energyKcalDisplayFactor);
  const nutritionRows = nutrition?.rows ?? null;
  const nutritionSources = nutritionRows
    ? distinctNutritionSourceTags(
        effectiveRecipe.ingredients.flatMap((line) => {
          const ingredient = ingredientsById.get(line.ingredientId);
          // En linje uten vekt («etter smak») bidrar ikke, så kilden hennes er ikke brukt.
          return ingredient && resolveIngredientMassGrams(line, ingredient).grams !== undefined
            ? (evidenceByIngredientId.get(line.ingredientId) ?? []).filter(isNutrientEvidence)
            : [];
        }),
      )
    : [];
  const environment = estimateRecipeEnvironmentPerServing({
    recipe,
    ingredientsById,
    evidenceByIngredientId,
    recipesById,
    notApplicableIngredientIds: environmentNotApplicableIds(ingredientsById, closedGaps),
  });
  const environmentResult = buildEnvironmentRows(environment);
  const environmentRows = environmentResult?.rows ?? null;
  // Faktabasert kr/porsjon-estimat fra Kassalapp-prisbevis (ikke en skår; ADR 0078/0079). Vises bare
  // når minst én masse-løst linje hadde prisbevis – ellers ingen pris (ikke en oppdiktet 0).
  const priceResult = estimateRecipePricePerServing({
    recipe,
    ingredientsById,
    evidenceByIngredientId,
    recipesById,
    priceByIngredientId: prices.observationByIngredientId,
    soldFractionByFoodId: soldEdibleFractionByFoodId,
    notApplicableIngredientIds: new Set([
      ...KASSALAPP_PRICE_DENYLIST,
      ...closedGapIngredientIds(closedGaps, "price"),
    ]),
  });
  // Under dekningsgaten (ADR 20261214-0rc7) gir scoring ingen kr/porsjon; da sier vi hva som mangler.
  const hasPrice = priceResult.price !== undefined;
  const nameOf = (id: string) => ingredientsById.get(id)?.canonicalName ?? id;
  const priceMissingIngredients = priceResult.missingPriceIngredientIds.map(nameOf);
  const priceUncorrectedIngredients = priceResult.uncorrectedPriceIngredientIds.map(nameOf);
  const pricedIngredientIds = [...new Set(priceResult.lineItems.map((li) => li.ingredientId))];
  const namesWithAdjustment = (kind: PriceAdjustment["kind"]) =>
    pricedIngredientIds
      .filter((id) => prices.adjustmentByIngredientId.get(id)?.kind === kind)
      .map(nameOf);
  const priceEstimatedIngredients = namesWithAdjustment("adjusted");
  const priceUnadjustedIngredients = namesWithAdjustment("unadjusted");
  const pricePerServingNok = hasPrice
    ? Math.round((priceResult.price?.nokPerServing ?? 0) * 10) / 10
    : undefined;
  const priceSources: SourceLike[] = hasPrice
    ? [
        {
          id: "src-kassalapp",
          title: KASSALAPP_TITLE,
          sourceType: "database",
          notes: KASSALAPP_LICENSE,
          approvalStatus: "approved",
          allowedForDimensions: ["price"],
        },
        ...(priceEstimatedIngredients.length > 0 ? [SSB_PRICE_INDEX_SOURCE] : []),
      ]
    : [];
  // Typisk kr/porsjon-spenn: summen av ingrediensenes lave og høye pris.
  const round1 = (n: number) => Math.round(n * 10) / 10;
  const hasPriceRange = hasPrice && priceResult.lineItems.some((li) => li.hasBand);
  const sumOf = (value: (li: RecipePriceLineItem) => number) =>
    priceResult.lineItems.reduce((sum, li) => sum + value(li), 0);
  const priceRangeLowNok = hasPriceRange
    ? round1(sumOf((li) => li.costPerServingLowNok))
    : undefined;
  const priceRangeHighNok = hasPriceRange
    ? round1(sumOf((li) => li.costPerServingHighNok))
    : undefined;
  // Forklarbar oppdeling: høyest bidrag først. Per linje viser vi hovedtall + typisk spenn. Vi navngir bevisst IKKE konkrete produkter/merker.
  const priceBreakdown: RecipePriceLineView[] | undefined = hasPrice
    ? priceResult.lineItems
        .map((li) => ({
          ingredientId: li.ingredientId,
          name: nameOf(li.ingredientId),
          grams: li.grams,
          nokPerKg: li.nokPerKg,
          costPerServingNok: li.costPerServingNok,
          costPerServingLowNok: li.costPerServingLowNok,
          costPerServingHighNok: li.costPerServingHighNok,
        }))
        .sort((a, b) => b.costPerServingNok - a.costPerServingNok)
    : undefined;
  const scores = scoresFromRecipeResult(recipeResult);
  // Attribusjon for miljøkortet: tas med så snart vi viser miljøtall (rader) eller en miljøskår,
  // ikke bare når den normaliserte skåren finnes.
  const environmentSources: SourceLike[] =
    recipeResult.environment || environmentRows
      ? distinctEnvironmentSources(
          distinctIds.flatMap((id) => evidenceByIngredientId.get(id) ?? []),
        )
      : [];
  // Underoppskrift-sammensetning (ADR 0120, slice 6): de utflatede råvarene per foreldrelinje-indeks,
  // for forklarbar «inneholder underoppskrift X»-visning. Bare masse-løste gram-linjer tas med
  // (sentinel-/uløste linjer har ingen masse å vise).
  const subRecipeComponentsByOrigin = new Map<
    number,
    { ingredientId: string; name: string; grams: number }[]
  >();
  effectiveRecipe.ingredients.forEach((effLine, k) => {
    const origin = lineOrigins[k] ?? k;
    if (recipe.ingredients[origin]?.subRecipeId === undefined) return;
    const ingredient = ingredientsById.get(effLine.ingredientId);
    const grams = ingredient && resolveIngredientMassGrams(effLine, ingredient).grams;
    if (grams === undefined) return;
    const list = subRecipeComponentsByOrigin.get(origin) ?? [];
    list.push({
      ingredientId: effLine.ingredientId,
      name: ingredient?.canonicalName ?? effLine.ingredientId,
      grams,
    });
    subRecipeComponentsByOrigin.set(origin, list);
  });

  // Linjenivå-substitusjoner (ADR 0124): løs alternativ-navn mot HELE korpuset (mvtIngredientById),
  // ikke bare oppskriftens egne ingredienser, siden et alternativ ofte er en ANNEN råvare. No-op for
  // oppskrifter uten substitusjoner. Demo-data leses fra `recipe-substitutions`; ekte data vil senere
  // komme fra `ingredient_substitutions`-laget (PR #342).
  const lineSubstitutions = resolveLineSubstitutions(
    substitutionsByRecipeId.get(recipe.id) ?? [],
    (ingredientId) => mvtIngredientById.get(ingredientId)?.canonicalName ?? ingredientId,
  );

  const { ingredients: linesWithCoating } = withCoatingShares(recipe, ingredientsById);
  const coatingIsSourced = recipe.ingredients.every((line) => {
    const ingredient = ingredientsById.get(line.ingredientId);
    return line.coating?.role !== "coated" || (ingredient && isFishForCoating(ingredient));
  });
  const ingredientViews: RecipeIngredientView[] = recipe.ingredients.map((line, index) => {
    const ingredient = ingredientsById.get(line.ingredientId);
    const substitutions = lineSubstitutions.get(index);
    const cooked = cookedFormOfLine(line, ingredient);
    const name = ingredient?.canonicalName ?? line.ingredientId;
    const presented = presentIngredientLine(line, name);
    const measure = ingredient && practicalMeasure(line, ingredient);
    const quantityRule = quantityRuleFor(recipe.id, {
      ingredientId: line.ingredientId,
      category: ingredient?.category ?? "annet",
      countedUnit: line.countedUnit,
      condition: line.condition,
      note: line.note,
    });
    const subRecipe =
      line.subRecipeId !== undefined
        ? {
            recipeId: line.subRecipeId,
            title: recipesById.get(line.subRecipeId)?.title ?? line.subRecipeId,
            components: subRecipeComponentsByOrigin.get(index) ?? [],
          }
        : undefined;
    return {
      ingredientId: line.ingredientId,
      displayQuantity: line.displayQuantity,
      displayQuantityMin: line.displayQuantityMin,
      displayUnit: line.displayUnit,
      unspecifiedQuantity: line.unspecifiedQuantity,
      section: line.section,
      countedUnit: line.countedUnit,
      note: presented.details,
      optional: line.optional,
      name,
      lineName: presented.name,
      ...(quantityRule.countable && presented.countedName !== undefined
        ? { countedName: presented.countedName }
        : {}),
      purchaseName: purchaseName(line, name),
      ...(presented.estimateBasis !== undefined ? { estimateBasis: presented.estimateBasis } : {}),
      ...(presented.calculationNote !== undefined
        ? { calculationNote: presented.calculationNote }
        : {}),
      ...(isEstimatedPortion(line) ? { estimatedPortion: true as const } : {}),
      ...(measure !== undefined ? { practicalMeasure: measure } : {}),
      ...(isMetricInSource(line) ? { isMetricInSource: true as const } : {}),
      slug: ingredient?.slug,
      gramPerPiece: gramPerPieceFor(line, ingredient),
      gramPerCountedUnit: ingredient?.gramPerCountedUnit,
      densityGramPerMl: (cooked ?? (ingredient && weightFactsOfLine(line, ingredient)))
        ?.densityGramPerMl,
      canonicalGrams: line.canonicalUnit === "g" ? line.canonicalQuantity : undefined,
      canonicalMl: line.canonicalUnit === "ml" ? line.canonicalQuantity : undefined,
      category: ingredient?.category ?? "annet",
      quantityRule,
      ...liquidOfLine(line),
      ...edibleView(linesWithCoating[index] ?? line, ingredient, coatingIsSourced),
      ...(subRecipe !== undefined ? { subRecipe } : {}),
      ...(substitutions !== undefined ? { substitutions } : {}),
    };
  });
  // Kostmerke og allergener bygger på alle varene, også i en underoppskrift som mangler vekt og derfor ikke er
  // med i skårene. En underoppskrift som ikke finnes, har ukjent innhold uansett hva plassholderen heter.
  const linesByContentId = new Map<string, RecipeIngredient[]>();
  for (const line of linesWithSubRecipes(recipe, recipesById)) {
    const lines = linesByContentId.get(line.ingredientId);
    if (lines) lines.push(line);
    else linesByContentId.set(line.ingredientId, [line]);
  }
  const contents = [...linesByContentId].map(([id, lines]) => ({
    id,
    lines,
    ingredient: lines.some((line) => line.subRecipeId !== undefined)
      ? undefined
      : ingredientById.get(id),
  }));
  const known = contents.flatMap(({ ingredient }) => ingredient ?? []);
  const ingredientsKnown = known.length === contents.length;
  const ingredientContributions = buildIngredientContributions(
    recipe,
    effectiveRecipe,
    lineOrigins,
    ingredientsById,
    evidenceByIngredientId,
    prices,
    energyKcalDisplayFactor,
  );
  const { diet, condition: dietCondition = null } = ingredientsKnown ? recipeDietOf(known) : {};
  const dietChips: RecipeCardChip[] =
    diet !== undefined ? [{ kind: "neutral", icon: "leaf", label: DIET_LABELS_NB[diet] }] : [];
  return {
    id: recipe.id,
    slug: recipe.slug,
    title: recipe.title,
    description: recipe.description,
    updatedAt: recipe.updatedAt,
    ...servingsInfo(recipe),
    totalTimeMinutes: recipe.totalTimeMinutes,
    pricePerServingNok,
    priceRangeLowNok,
    priceRangeHighNok,
    comparablePriceNok: priceResult.comparableNokPerServing,
    // Fullstendig bare når ALLE linjer har både masse og pris: en linje uten masse har heller ingen
    // kostnad, så summen er da et minstemål (samme regel som næring og klima, issue #603).
    priceComplete: hasPrice ? priceResult.complete : undefined,
    priceMissingIngredients,
    priceUncorrectedIngredients,
    priceEstimatedIngredients,
    priceUnadjustedIngredients,
    priceBreakdown,
    tags: recipe.tags,
    categories: recipe.categories,
    ingredients: ingredientViews,
    ...fixedAmountsOf(recipe.id),
    allIngredients: [
      ...new Set([
        ...recipe.ingredients.map((line) => line.ingredientId),
        ...linesByContentId.keys(),
      ]),
    ].map((id) => ({
      id,
      name: ingredientById.get(id)?.canonicalName ?? id,
      category: ingredientById.get(id)?.category ?? "annet",
    })),
    equipment: recipe.equipment,
    preparationSteps: recipe.preparationSteps,
    cookingSteps: recipe.cookingSteps,
    steps: recipe.steps,
    instructions: recipeInstructionTexts(recipe),
    source: toSourceLike(recipe.source),
    adaptationNotes: recipe.adaptation ? describeAdaptation(recipe.adaptation) : [],
    priceSources,
    dietChips,
    diet: diet ?? null,
    ingredientsKnown,
    dietCondition,
    allergens: recipeAllergensOf(
      contents.map(({ id, lines, ingredient }) => ({
        name: ingredientNameById(id),
        ingredient,
        imported: importedIngredientById(id),
        aliases: aliasesFor(id).map((alias) => alias.alias),
        fresh: lines.every((line) => isFreshNote(line.note)),
      })),
    ),
    // Ingen eksempel-stemmer på ekte publiserte oppskrifter; ekte brukervurderinger legges på
    // av detaljsiden (getLiveRecipeRatings) når Supabase er tilgjengelig (Codex P2, PR #165).
    rating: undefined,
    scores,
    nutritionRows,
    nutritionSources,
    nutritionComplete: nutrition?.complete ?? false,
    environmentRows,
    environmentComplete: environmentResult?.complete ?? false,
    climateMissingIngredients: environment.missingClimateIngredientIds.map(nameOf),
    environmentSources,
    weightMissingIngredients,
    uncountedIngredients,
    weightStandIns,
    welfareGapIngredientIds: recipeResult.welfare.assessed
      ? (recipeResult.welfare.gap?.ingredientIds ?? [])
      : [],
    energyLabel: null,
    energyPerServingKcal,
    energyPerServingKcalIsEstimate,
    personalPortion: personalPortionOf(
      recipe,
      { energyPerServingKcal, ingredientContributions },
      ingredientsById,
    ),
    ingredientContributions,
  };
}

// De synkrone visningsmodellene (`recipeViews`/`recipeViewBySlug`) som tidligere bygde på det innebakte
// bundlet er flyttet til det Node-only test-fixturet `recipe-data.fixtures.ts` (ADR 0143): de brukes kun
// av tester, og må ikke trigge filsystem-fallbacken ved prod-modul-init. De brukerrettede stiene leser
// live fra DB (`publishedRecipeViews`).

const NO_RECIPE_IDS: ReadonlySet<string> = new Set();

/**
 * Bygger ingrediens→oppskrift-indeksen fra et SETT visninger (id-er + id→ingrediens-sett). Bygges fra de
 * PASSEDE visningene – ikke et statisk modul-nivå-indeks – slik at admin-overlegg (ADR 0132) som endrer
 * ingrediens-settet reflekteres (Codex P2): de passede visningene er allerede dedupet på id (innbakt
 * vinner i `mergeApprovedReviewableViews`), så hver visnings egne linjer er autoritative. Datasettet er
 * lite (titalls oppskrifter), så per-forespørsel-bygging er neglisjerbart.
 */
function buildIngredientRecipeIndex(views: readonly RecipeView[]): {
  ids: ReadonlySet<string>;
  index: ReadonlyMap<string, ReadonlySet<string>>;
} {
  const index = new Map<string, Set<string>>();
  for (const view of views) {
    for (const line of view.ingredients) {
      let ids = index.get(line.ingredientId);
      if (ids === undefined) {
        ids = new Set();
        index.set(line.ingredientId, ids);
      }
      ids.add(view.id);
    }
  }
  return { ids: new Set(views.map((view) => view.id)), index };
}

/**
 * Ren kjerne: oppskriftene blant `views` som bruker `ingredientId`. Innbakte oppskrifter slås opp
 * i `embeddedIndex` (O(1)); øvrige (godkjente reviewable – få, og ikke i indeksen) sjekkes mot sine
 * egne ingredienslinjer. Slik kan en forkastet kandidat med kolliderende id aldri feilaktig markere
 * en innbakt oppskrift.
 */
export function selectRecipesUsingIngredient(
  ingredientId: string,
  views: readonly RecipeView[],
  embeddedIds: ReadonlySet<string>,
  embeddedIndex: ReadonlyMap<string, ReadonlySet<string>>,
): RecipeView[] {
  const hits = embeddedIndex.get(ingredientId) ?? NO_RECIPE_IDS;
  return views.filter((view) =>
    embeddedIds.has(view.id)
      ? hits.has(view.id)
      : view.ingredients.some((line) => line.ingredientId === ingredientId),
  );
}

/**
 * Oppskriftene – blant de gitte synlige visningene – som bruker ingrediensen. Indeksen bygges fra de
 * passede visningene, så et admin-overlegg (ADR 0132) som la til/fjernet ingrediensen reflekteres i
 * «Brukes i»-listen (Codex P2).
 */
export function recipesUsingIngredient(
  ingredientId: string,
  views: readonly RecipeView[],
): RecipeView[] {
  const { ids, index } = buildIngredientRecipeIndex(views);
  return selectRecipesUsingIngredient(ingredientId, views, ids, index);
}

/**
 * Slår sammen de innbakte publiserte oppskriftene med de needs_review-oppskriftene admin har
 * godkjent (`approvedCandidateIds`). Ren funksjon – deduplisert på oppskrift-id (innbakt vinner).
 */
export function mergeApprovedReviewableViews(
  published: readonly RecipeView[],
  reviewableByCandidateId: ReadonlyMap<string, RecipeView>,
  approvedCandidateIds: ReadonlySet<string>,
): RecipeView[] {
  if (approvedCandidateIds.size === 0) return [...published];
  const byId = new Map(published.map((view) => [view.id, view]));
  // Dedup på BÅDE id og slug: en godkjent oppskrift som deler id eller slug med en innbakt utelates
  // (innbakt vinner), så vi aldri får duplikatkort eller kolliderende React-nøkler/slug-oppslag.
  const slugs = new Set(published.map((view) => view.slug));
  for (const [candidateId, view] of reviewableByCandidateId) {
    if (approvedCandidateIds.has(candidateId) && !byId.has(view.id) && !slugs.has(view.slug)) {
      byId.set(view.id, view);
      slugs.add(view.slug);
    }
  }
  return [...byId.values()];
}

/**
 * Kandidat-id-er admin har godkjent for publisering (Supabase). Tom mengde ved feil/ukonfigurert. En oppskrift
 * uten serveringsrolle regnes ikke som godkjent (#825).
 */
async function approvedCandidateIds(): Promise<Set<string>> {
  const { reviewable } = loadPipelineReference();
  const decisions = currentRecipeReviewDecisions(
    await loadRecipeReviewDecisions(),
    reviewable.map(({ candidateId, versionStarts }) => ({ id: candidateId, ...versionStarts })),
  );
  const withoutServingRole = new Set(
    reviewable.filter(({ recipe }) => !hasServingRole(recipe)).map((entry) => entry.candidateId),
  );
  return new Set(
    decisions
      .filter((decision) => decision.decision === "approved")
      .map((decision) => decision.candidateId)
      .filter((id) => !withoutServingRole.has(id)),
  );
}

// Visningsmodeller (innbakte + reviewable) bygd fra request-dataen med en gitt datalån-utvidelse. Etter
// ADR 0141 kommer `data.recipes` LIVE fra DB, så cache-nøkkelen må også fange oppskrifts-INNHOLDET (ikke
// bare lån-signaturen): vi nøkler på `expansion.signature` + velferds-signaturen (DB∪seed-kildedyr,
// ADR 0131-speil) + en billig innholds-signatur av oppskrifts-settet (`id:updatedAt`). Da gjenbrukes
// byggede visninger på tvers av requests så lenge lånet, kildedyr-settet OG DB-korpuset er uendret, men
// en admin-endring i DB (ny `updatedAt`, nytt lån eller nytt kildedyr) gir ny nøkkel og rebygging. En
// liten LRU begrenser minnet.
const activeBorrowViewsCache = new Map<
  string,
  { embedded: RecipeView[]; reviewable: Map<string, RecipeView> }
>();
const ACTIVE_BORROW_VIEWS_CACHE_MAX = 8;

/** Billig, deterministisk innholds-signatur for et oppskrifts-sett (fanger admin-endringer i DB). */
function recipesContentSignature(recipes: readonly Recipe[]): string {
  return recipes.map((recipe) => `${recipe.id}:${recipe.updatedAt}`).join("|");
}

/** Det agentene og redaktøren har lagt i databasen, og som oppskriftsberegningen skal bruke. */
interface LiveRecipeData {
  borrows: BorrowExpansion;
  welfare: WelfareEvidenceExpansion;
  prices: PriceExpansion;
  adminEvidence: AdminEvidenceExpansion;
  displayOverrides: DisplayOverrides;
  closedGaps: ReadonlySet<string>;
}

async function loadLiveRecipeData(): Promise<LiveRecipeData> {
  const [borrows, welfare, prices, adminEvidence, displayOverrides, closedGaps] = await Promise.all(
    [
      loadActiveBorrowExpansion(),
      loadActiveWelfareExpansion(),
      loadActivePriceExpansion(),
      loadActiveAdminEvidenceExpansion(),
      loadActiveDisplayOverrides(),
      loadClosedGapKeys(),
    ],
  );
  return { borrows, welfare, prices, adminEvidence, displayOverrides, closedGaps };
}

/** Regner ut visningen av én oppskrift. `extraEvidence` er bevis som bare gjelder denne utregningen. */
export type RecipeViewer = (
  recipe: Recipe,
  extraEvidence?: ReadonlyMap<string, EvidenceItem[]>,
) => RecipeView;

/** Av akkurat de linjene oppskriften har. */
function dishViewerWith(
  live: LiveRecipeData,
  recipesById: ReadonlyMap<string, Recipe>,
): RecipeViewer {
  return (recipe, extraEvidence) =>
    pipelineRecipeView(
      recipe,
      live.borrows,
      recipesById,
      live.welfare.welfareEvidenceByIngredientId,
      extraEvidence,
      live.prices,
      live.adminEvidence,
      live.displayOverrides,
      live.closedGaps,
    );
}

/** Med måltidet retten er en del av (`RecipeView.wholeMeal`). */
function recipeViewerWith(...basis: Parameters<typeof dishViewerWith>): RecipeViewer {
  const viewOf = dishViewerWith(...basis);
  return (recipe, extraEvidence) => withStandardMeal(recipe, (dish) => viewOf(dish, extraEvidence));
}

/** Det som trengs for å regne på en publisert rett med et valgt tilbehør. */
export interface MealSource {
  recipeById: ReadonlyMap<string, Recipe>;
  viewOf: RecipeViewer;
}

export async function loadMealSource(): Promise<MealSource> {
  const [recipes, data, live] = await Promise.all([
    publishedRecipes(),
    loadPublishedPipelineData(),
    loadLiveRecipeData(),
  ]);
  return {
    recipeById: new Map(recipes.map((recipe) => [recipe.id, recipe])),
    viewOf: dishViewerWith(live, new Map(data.recipes.map((recipe) => [recipe.id, recipe]))),
  };
}

/**
 * Samme utregning som på nettsiden, for en oppskrift som ikke er publisert ennå (#708, #755). Brukes av
 * forhåndsvisningene i admin og agentkøen, så de viser de samme tallene som leseren får.
 */
export async function loadRecipeViewer(): Promise<RecipeViewer> {
  return recipeViewerWith(await loadLiveRecipeData(), pipelineRecipesById());
}

/** Ingrediensene slik `loadRecipeViewer` regner med dem. */
export async function loadIngredientsById(): Promise<ReadonlyMap<string, Ingredient>> {
  const { borrows, displayOverrides } = await loadLiveRecipeData();
  return ingredientByIdFor(borrows, displayOverrides);
}

function activeBorrowViews(
  data: PublishedPipelineData,
  live: LiveRecipeData,
  viewer: RecipeViewer,
): {
  embedded: RecipeView[];
  reviewable: Map<string, RecipeView>;
} {
  const key = `${live.borrows.signature}#${live.welfare.signature}#${live.prices.signature}#${live.adminEvidence.signature}#${displayOverridesSignature(live.displayOverrides)}#${[...live.closedGaps].sort().join()}#${recipesContentSignature(
    data.recipes,
  )}#${recipesContentSignature(data.reviewable.map((entry) => entry.recipe))}`;
  const cached = activeBorrowViewsCache.get(key);
  if (cached) return cached;
  const result = {
    embedded: data.recipes.map((recipe) => viewer(recipe)),
    reviewable: new Map(
      data.reviewable.map((entry) => [entry.candidateId, viewer(entry.recipe)] as const),
    ),
  };
  // LRU-aktig: fjern eldste når taket nås (Map bevarer innsettingsrekkefølge).
  if (activeBorrowViewsCache.size >= ACTIVE_BORROW_VIEWS_CACHE_MAX) {
    const oldest = activeBorrowViewsCache.keys().next().value;
    if (oldest !== undefined) activeBorrowViewsCache.delete(oldest);
  }
  activeBorrowViewsCache.set(key, result);
  return result;
}

/**
 * Effektivt PUBLISERTE oppskrifter PER FORESPØRSEL: de innbakte publiserte + de needs_review-
 * oppskriftene admin har godkjent i appen (ADR 0082). Godkjenningene leses fra Supabase, så en
 * oppskrift blir synlig straks admin trykker «Godkjenn» – uten ny deploy. Degraderer til kun de
 * innbakte når Supabase mangler/feiler.
 *
 * Datalån (ADR 0131): når admin har lagt inn DB-lån, rekalkuleres skårene med DB∪seed (DB vinner) per
 * forespørsel. Uten DB-lån brukes de statiske, seed-baserte visningene uendret (rask sti).
 */
export async function publishedRecipeViews(): Promise<RecipeView[]> {
  const [data, live, approved, overrides] = await Promise.all([
    loadPublishedPipelineData(),
    loadLiveRecipeData(),
    approvedCandidateIds(),
    loadActiveRecipeOverrides(),
  ]);
  // Oppskrift-oppslag for underoppskrift-utflating: request-settet (live fra DB, ADR 0141).
  const recipesById = new Map(data.recipes.map((recipe) => [recipe.id, recipe] as const));
  const viewer = recipeViewerWith(live, recipesById);
  const effective = (recipe: Recipe) => applyRecipeOverrideIfAny(recipe, overrides);
  const menuFacts = await loadMenuFactsFor(
    [...data.recipes, ...data.reviewable.map(({ recipe }) => recipe)].map(effective),
  );
  // Legges på til slutt, så de mellomlagrede visningene ikke må regnes på nytt når en vurdering godkjennes.
  const withMenuFacts = (views: RecipeView[]): RecipeView[] =>
    menuFacts.size === 0
      ? views
      : views.map((view) => {
          const facts = menuFacts.get(view.id);
          return facts ? { ...view, menuFacts: facts } : view;
        });
  // Admin-overlegg (ADR 0132) endrer ingredienslista per oppskrift → rebygg de berørte visningene med
  // overleggene anvendt FØR `pipelineRecipeView` (som regner skår på nytt fra lista – admin overstyrer
  // aldri skår). Sjelden (admin-redigert), så ingen caching her; den cachede borrow-stien beholdes når
  // det ikke finnes overlegg.
  if (overrides.size > 0) {
    const embedded = data.recipes.map((recipe) => viewer(effective(recipe)));
    const reviewable = new Map(
      data.reviewable.map((entry) => [entry.candidateId, viewer(effective(entry.recipe))] as const),
    );
    return withMenuFacts(mergeApprovedReviewableViews(embedded, reviewable, approved));
  }
  const { embedded, reviewable } = activeBorrowViews(data, live, viewer);
  return withMenuFacts(mergeApprovedReviewableViews(embedded, reviewable, approved));
}

export async function publishedRecipeViewBySlug(slug: string): Promise<RecipeView | undefined> {
  return (await publishedRecipeViews()).find((view) => view.slug === slug);
}

/**
 * Effektivt publiserte RÅ oppskrifter (`Recipe`) per forespørsel: innbakte publiserte + godkjente
 * needs_review-oppskrifter (ADR 0082). For konsumenter som trenger selve oppskriften, ikke visnings-
 * modellen (f.eks. veiledet matlaging). Deduplisert på id (innbakt vinner).
 *
 * Admin-overlegg (ADR 0132/0152) anvendes også her, slik at redigerte ingredienser, steg, utstyr og
 * detaljer er visningssannheten i ALLE flater (veiledet matlaging, steg-utledning, søk, bruk-telling)
 * – ikke bare i visningsmodellene.
 */
export async function publishedRecipes(): Promise<Recipe[]> {
  const [data, approved, overrides] = await Promise.all([
    loadPublishedPipelineData(),
    approvedCandidateIds(),
    loadActiveRecipeOverrides(),
  ]);
  const byId = new Map(data.recipes.map((recipe) => [recipe.id, recipe]));
  if (approved.size > 0) {
    const slugs = new Set(data.recipes.map((recipe) => recipe.slug));
    for (const entry of data.reviewable) {
      const { recipe } = entry;
      if (approved.has(entry.candidateId) && !byId.has(recipe.id) && !slugs.has(recipe.slug)) {
        byId.set(recipe.id, recipe);
        slugs.add(recipe.slug);
      }
    }
  }
  const recipes = [...byId.values()];
  return overrides.size > 0
    ? recipes.map((recipe) => applyRecipeOverrideIfAny(recipe, overrides))
    : recipes;
}
