import {
  closedGapIngredientIds,
  gapDimensionKey,
  type EvidenceItem,
  type EvidenceValueUnit,
  type Ingredient,
  type Recipe,
} from "@etisk-mat/domain";
import { resolveRecipeMassLines, type UnresolvedMassLine } from "./mass";
import { withoutNotApplicableLines, type MassCoverageBasis } from "./massCoverage";
import { MICRONUTRIENT_UNITS } from "./healthV2";
import { buildEffectiveRecipe } from "./subRecipeFlatten";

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
 * «Ikke aktuelt» (ADR 0178, #884): en linje uten næringstall der næring er avgjort «ikke aktuelt», bidrar 0
 * og teller som dekket, som for miljø og pris. Den er ikke «mangler», så de andre linjene skaleres ikke opp
 * for å dekke den. For sauser og smakstilsetninger gjelder det bare smaksmengder (`isTasteAmount`, #890).
 *
 * Se ADR 0021: dette er det faktabaserte steget (strategi C) før en eventuell normalisert
 * per-porsjon-skår.
 */

/**
 * Kjernenæringsstoff (per 100 g) – `health@0.2.0`-variablene. Disse avgjør `complete`: et fullt
 * resultat krever dekning for hele dette settet (slik det alltid har gjort).
 */
const CORE_NUTRIENT_UNITS = [
  "g_fiber",
  "g_protein",
  "g_salt",
  "g_sugar",
  "g_saturated_fat",
] as const;

/**
 * Supplerende gram-makroer (fett, karbohydrat) for et mer komplett næringspanel. De RAPPORTERES når
 * bevis finnes, men kreves IKKE for `complete` og gir ingen «mangler bevis»-caveat når de er
 * fraværende – så det å legge dem til endrer ikke `complete`/caveats for eksisterende input.
 */
const SUPPLEMENTARY_NUTRIENT_UNITS = ["g_fat", "g_carbohydrate"] as const;

/** Alle gram-næringsstoff vi summerer per porsjon. Energi rapporteres separat (se `ENERGY_UNITS`). */
export const NUTRIENT_UNITS = [...CORE_NUTRIENT_UNITS, ...SUPPLEMENTARY_NUTRIENT_UNITS] as const;
export type NutrientUnit = (typeof NUTRIENT_UNITS)[number];

const CORE_UNIT_SET: ReadonlySet<NutrientUnit> = new Set(CORE_NUTRIENT_UNITS);

/**
 * Energienheter (per 100 g). Rapporteres i et eget `energyPerServing`-felt (ikke gram), og påvirker
 * IKKE `complete` (som gjelder kjernenæringsstoffene). `kcal` og `kJ` er to representasjoner av samme
 * energi; vi summerer hver for seg ut fra hvilke bevis som finnes.
 */
export const ENERGY_UNITS = ["kcal", "kJ"] as const;
export type EnergyUnit = (typeof ENERGY_UNITS)[number];

/**
 * Mikronæringsstoff (per 100 g) – `mg_*`/`µg_*`-enhetene fra `health@1.2.0` (ADR 0100). De RAPPORTERES
 * når bevis finnes, men kreves IKKE for `complete` og gir ingen «mangler bevis»-caveat når de er
 * fraværende (mikronæring er typisk sparsomt dekket per ingrediens). Enhetslista deler kilde med
 * `MICRONUTRIENT_UNITS` i `healthV2`, så de aldri divergerer. Ett unntak: helseskåren måler vitamin A i
 * RAE, mens mengden vises i RE, som anbefalt inntak er oppgitt i (#846).
 */
export type MicronutrientUnit = EvidenceValueUnit;
export const REPORTED_MICRONUTRIENT_UNITS: readonly MicronutrientUnit[] = MICRONUTRIENT_UNITS.map(
  (unit) => (unit === "µg_vitamin_a_rae" ? "µg_vitamin_a_re" : unit),
);

/** Fysisk visningsenhet (mg/µg) utledet av enhetsprefikset. */
function micronutrientPhysicalUnit(unit: EvidenceValueUnit): "mg" | "µg" {
  return unit.startsWith("µg_") ? "µg" : "mg";
}

export interface RecipeNutrientsInput {
  recipe: Recipe;
  ingredientsById: ReadonlyMap<string, Ingredient>;
  evidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>;
  /**
   * Valgfritt oppslag for underoppskrifter (ADR 0120). Når oppgitt, flates linjer som refererer en
   * underoppskrift (`subRecipeId`) ut til underoppskriftens egne, masse-skalerte ingredienslinjer FØR
   * næringen summeres – så foreldrerettens mengder bygger på de faktiske råvarene (prinsipp 8). Uten
   * oppslaget (eller uten subRecipeId-linjer) er oppførselen identisk som før.
   */
  recipesById?: ReadonlyMap<string, Recipe>;
  /**
   * Ingredienser der næring er avgjort «ikke aktuelt». En slik linje uten næringstall teller som dekket
   * (bidrag 0), og en slik linje uten masse hindrer ikke `complete`. Sauser og smakstilsetninger teller bare
   * slik i smaksmengder. Uten settet er alt som før.
   */
  notApplicableIngredientIds?: ReadonlySet<string>;
}

export interface NutrientPerServing {
  /** Gram per porsjon. Delsum hvis ikke alle masse-løste linjer hadde bevis for næringsstoffet. */
  gramsPerServing: number;
  /** Antall masse-løste linjer som bidro med bevis for dette næringsstoffet. */
  contributingLines: number;
  /** True hvis alle masse-løste linjer hadde bevis for dette næringsstoffet eller er «ikke aktuelt». */
  complete: boolean;
}

export interface EnergyPerServing {
  /** Energi per porsjon i enhetens mål (kcal eller kJ). Delsum hvis ikke alle linjer hadde bevis. */
  amountPerServing: number;
  contributingLines: number;
  /** Antall masse-løste linjer uten bevis der næring er «ikke aktuelt» (bidrag 0, regnet som dekket). */
  notApplicableLines: number;
  complete: boolean;
  /**
   * Samlet løst masse (gram) for linjene med energibevis og linjene der næring er «ikke aktuelt». Brukes til å måle
   * energidekningen etter masse (`coveredMassGrams / totalResolvedMassGrams`) – grunnlaget for å
   * justere en delsum opp til et fullt anslag i `energyBaseForScaling` (kcal-skalering). Additivt.
   */
  coveredMassGrams: number;
}

export interface MicronutrientPerServing {
  /** Mengde per porsjon i stoffets fysiske enhet (mg/µg). Delsum hvis ikke alle linjer hadde bevis. */
  amountPerServing: number;
  /** Fysisk enhet for visning: «mg» eller «µg». */
  physicalUnit: "mg" | "µg";
  /** Antall masse-løste linjer som bidro med bevis for dette mikronæringsstoffet. */
  contributingLines: number;
  /** True hvis alle masse-løste linjer hadde bevis for dette mikronæringsstoffet. */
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
  unresolvedMassLines: UnresolvedMassLine[];
  /** Massegrunnlaget dekningen måles mot: uten linjer der næring er «ikke aktuelt» og masse mangler. */
  coverageBasis: MassCoverageBasis;
  /** True når alle linjer uten masse er «ikke aktuelt» for næring (ellers er hver sum et minstemål). */
  massComplete: boolean;
  /** Per-porsjon-mengde per gram-næringsstoff som minst én linje hadde bevis for. */
  nutrientsPerServing: Partial<Record<NutrientUnit, NutrientPerServing>>;
  /** Per-porsjon-energi (kcal/kJ) som minst én linje hadde bevis for. Påvirker ikke `complete`. */
  energyPerServing: Partial<Record<EnergyUnit, EnergyPerServing>>;
  /**
   * Per-porsjon-mikronæring (mg/µg) som minst én linje hadde bevis for. Påvirker ikke `complete`
   * (mikronæring er supplerende/sparsomt dekket; manglende stoff antas ALDRI å være 0).
   */
  micronutrientsPerServing: Partial<Record<MicronutrientUnit, MicronutrientPerServing>>;
  /** True bare hvis `massComplete` OG alle KJERNE-næringsstoff er fullt dekket. */
  complete: boolean;
  caveats: string[];
}

/** Finner per-100g-verdien for ett næringsstoff/energienhet på én ingrediens (første treff). */
export function findNutrientValue(
  evidence: EvidenceItem[],
  ingredientId: string,
  unit: NutrientUnit | EnergyUnit | MicronutrientUnit,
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
 * Repo-eiers regel efd46982 sier «ikke aktuelt» om smakstilsetninger «brukt i teskjemengder». Grensen er
 * 1 ss per oppskrift (15 ml eller 15 g), foreslått av Kunnskap i #890.
 */
const MAX_TASTE_AMOUNT = 15;

/**
 * Er ingrediensen brukt i smaksmengde i hele oppskriften? Linjer uten mengde («etter smak») teller som 0.
 * En oppgitt mengde vi ikke kan måle, som en telt vare uten vekt, er ikke vist å være liten.
 */
function isTasteAmount(
  lines: Recipe["ingredients"],
  gramsByLineIndex: ReadonlyMap<number, number>,
  ingredientId: string,
): boolean {
  const total = lines.reduce((sum, line, index) => {
    if (line.ingredientId !== ingredientId || line.unspecifiedQuantity) return sum;
    const isMeasured = line.canonicalUnit === "g" || line.canonicalUnit === "ml";
    const amount = isMeasured ? line.canonicalQuantity : gramsByLineIndex.get(index);
    return sum + (amount ?? Infinity);
  }, 0);
  return total <= MAX_TASTE_AMOUNT;
}

/** Godkjenningen «ikke aktuelt» for næring som gjelder i oppskriften: alt unntatt sauser over smaksmengde. */
function notApplicableIn(
  recipe: Recipe,
  { resolvedMassLines }: ReturnType<typeof resolveRecipeMassLines>,
  ids: ReadonlySet<string>,
  ingredientsById: ReadonlyMap<string, Ingredient>,
): Set<string> {
  const gramsByLineIndex = new Map(resolvedMassLines.map((l) => [l.lineIndex, l.grams]));
  return new Set(
    [...ids].filter(
      (id) =>
        ingredientsById.get(id)?.category !== "sauser_smakstilsetninger" ||
        isTasteAmount(recipe.ingredients, gramsByLineIndex, id),
    ),
  );
}

/**
 * De avklarte datahullene (`gapDimensionKey`) som gjelder i denne oppskriften (#938). Næring for en saus eller
 * smakstilsetning er bare avklart i smaksmengder; brukes det mer, står hullet åpent her, som i næringssummen.
 * Alle veier som spør om et hull er avklart for en oppskrift, bruker denne.
 */
export function closedGapsForRecipe(
  recipe: Recipe,
  closedGaps: ReadonlySet<string>,
  context: {
    recipesById: ReadonlyMap<string, Recipe>;
    ingredientsById: ReadonlyMap<string, Ingredient>;
  },
): ReadonlySet<string> {
  const ids = closedGapIngredientIds(closedGaps, "nutrition");
  if (ids.size === 0) return closedGaps;
  const { effectiveRecipe } = buildEffectiveRecipe(recipe, context);
  const massLines = resolveRecipeMassLines(effectiveRecipe, context.ingredientsById);
  const valid = notApplicableIn(effectiveRecipe, massLines, ids, context.ingredientsById);
  const reopened = new Set(
    [...ids].filter((id) => !valid.has(id)).map((id) => gapDimensionKey(id, "nutrition")),
  );
  return new Set([...closedGaps].filter((key) => !reopened.has(key)));
}

/**
 * Estimerer næringsmengder per porsjon for en oppskrift. Kaster aldri – manglende masse/bevis gir
 * delsummer og forklarende `caveats`, og senker dekningen.
 */
export function estimateRecipeNutrientsPerServing(
  input: RecipeNutrientsInput,
): RecipeNutrientsPerServing {
  const { ingredientsById, evidenceByIngredientId } = input;
  // Underoppskrift-utflating (ADR 0120): flat ut subRecipeId-linjer FØR næringen summeres.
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
  const notApplicable = notApplicableIn(
    recipe,
    massLines,
    input.notApplicableIngredientIds ?? new Set(),
    ingredientsById,
  );
  const coverageBasis = withoutNotApplicableLines(massLines, notApplicable);
  const massComplete = coverageBasis.unresolvedMassLines.length === 0;
  const estimatedServingMassGrams = servings > 0 ? totalResolvedMassGrams / servings : 0;
  const massCoverage = totalLines === 0 ? 0 : resolvedLines / totalLines;

  /** Summen for ett stoff, eller undefined når ingen linje har bevis for det. */
  const sumUnit = (unit: NutrientUnit | EnergyUnit | MicronutrientUnit) => {
    let total = 0;
    let contributingLines = 0;
    let notApplicableLines = 0;
    let coveredMassGrams = 0;
    for (const l of resolvedMassLines) {
      const value = findNutrientValue(
        evidenceByIngredientId.get(l.ingredientId) ?? [],
        l.ingredientId,
        unit,
      );
      if (value !== undefined) {
        total += (l.grams / 100) * value;
        contributingLines += 1;
      } else if (notApplicable.has(l.ingredientId)) {
        notApplicableLines += 1;
      } else {
        continue;
      }
      coveredMassGrams += l.grams;
    }
    if (contributingLines === 0) return undefined;
    return {
      perServing: servings > 0 ? total / servings : 0,
      contributingLines,
      notApplicableLines,
      coveredMassGrams,
      complete: contributingLines + notApplicableLines === resolvedLines,
    };
  };

  const nutrientsPerServing: Partial<Record<NutrientUnit, NutrientPerServing>> = {};
  let allNutrientsComplete = resolvedLines > 0;
  for (const unit of NUTRIENT_UNITS) {
    const sum = sumUnit(unit);
    // Bare kjernenæringsstoff påvirker `complete`; supplerende makroer er valgfrie.
    if (CORE_UNIT_SET.has(unit) && sum?.complete !== true) allNutrientsComplete = false;
    if (sum === undefined) continue;
    const { perServing, contributingLines, complete } = sum;
    nutrientsPerServing[unit] = { gramsPerServing: perServing, contributingLines, complete };
  }

  // Energi summeres separat (eget felt, ikke gram) og påvirker ikke `complete`.
  const energyPerServing: Partial<Record<EnergyUnit, EnergyPerServing>> = {};
  for (const unit of ENERGY_UNITS) {
    const sum = sumUnit(unit);
    if (sum === undefined) continue;
    const { perServing, ...rest } = sum;
    energyPerServing[unit] = { amountPerServing: perServing, ...rest };
  }

  // Mikronæring (mg/µg) summeres separat (eget felt) og påvirker IKKE `complete` – den er supplerende
  // og sparsomt dekket per ingrediens. Manglende stoff antas aldri å være 0; det utelates bare.
  const micronutrientsPerServing: Partial<Record<MicronutrientUnit, MicronutrientPerServing>> = {};
  let anyMicronutrientPartial = false;
  for (const unit of REPORTED_MICRONUTRIENT_UNITS) {
    const sum = sumUnit(unit);
    if (sum === undefined) continue;
    if (!sum.complete) anyMicronutrientPartial = true;
    micronutrientsPerServing[unit] = {
      amountPerServing: sum.perServing,
      physicalUnit: micronutrientPhysicalUnit(unit),
      contributingLines: sum.contributingLines,
      complete: sum.complete,
    };
  }

  const caveats: string[] = [
    "Faktabaserte per-porsjon-næringsmengder (ikke en normalisert helseskår). Foreløpig, ikke validert.",
    ...subRecipeCaveats,
  ];
  const massReasonText: Record<string, string> = {
    missing_ingredient: "mangler ingrediensdata",
    missing_density: "mangler tetthet (ml→g)",
    missing_canonical_mass: "telt enhet uten kjent standardvekt",
    missing_edible_fraction: "vekt med bein, skall eller væske uten kjent spiselig andel",
    undecided_measured_form: "uavklart om mengden er målt før eller etter koking",
    missing_coating_amount: "panering der det ikke kan regnes ut hvor mye som fester seg",
    unspecified_quantity: "bevisst mengdeløs («etter smak»)",
  };
  for (const u of unresolvedMassLines) {
    const why = massReasonText[u.reason] ?? "mangler masse";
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
  for (const unit of ENERGY_UNITS) {
    const entry = energyPerServing[unit];
    if (entry !== undefined && !entry.complete) {
      caveats.push(
        `${unit}: kun ${entry.contributingLines} av ${resolvedLines} masse-løste linjer har bevis; delsum.`,
      );
    }
  }
  if (resolvedLines === 0) {
    caveats.push("Ingen linjer fikk masse; ingen porsjonsmengder kunne beregnes.");
  }
  if (anyMicronutrientPartial) {
    caveats.push(
      "Mikronæring: enkelte verdier er delsummer (ikke alle ingredienser har mikronæringsdata).",
    );
  }

  return {
    servings,
    totalResolvedMassGrams,
    estimatedServingMassGrams,
    massCoverage,
    resolvedLines,
    totalLines,
    unresolvedMassLines,
    coverageBasis,
    massComplete,
    nutrientsPerServing,
    energyPerServing,
    micronutrientsPerServing,
    complete: massComplete && allNutrientsComplete,
    caveats,
  };
}
