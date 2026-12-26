import type { EvidenceItem, Ingredient, Recipe } from "@etisk-mat/domain";
import { resolveRecipeMassLines, type UnresolvedMassLine } from "./mass";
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
 *
 * «Ikke aktuelt» (ADR 20261214-0rc7): ingredienser der miljø er avgjort som ikke aktuelt (salt, vann og
 * tørket krydder, regel a76136bb) bidrar 0 og teller som dekket når `complete` avgjøres. De er ikke
 * «mangler»: summen er da komplett, ikke et minstemål.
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
  /**
   * Ingredienser der miljø er avgjort «ikke aktuelt». En slik linje uten miljøbevis teller som dekket
   * (bidrag 0), og en slik linje uten masse hindrer ikke `complete`. Uten settet er alt som før.
   */
  notApplicableIngredientIds?: ReadonlySet<string>;
}

export interface EnvironmentAmountPerServing {
  /** Mengde per porsjon i indikatorens enhet. Delsum hvis ikke alle masse-løste linjer hadde bevis. */
  amountPerServing: number;
  /** Antall masse-løste linjer som bidro med bevis for denne indikatoren. */
  contributingLines: number;
  /** Antall masse-løste linjer uten bevis der miljø er «ikke aktuelt» (bidrag 0, regnet som dekket). */
  notApplicableLines: number;
  /** True hvis alle masse-løste linjer hadde bevis for denne indikatoren eller er «ikke aktuelt». */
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
  unresolvedMassLines: UnresolvedMassLine[];
  /** Per-porsjon-mengde per indikator som minst én linje hadde bevis for. */
  environmentPerServing: Partial<Record<EnvironmentUnit, EnvironmentAmountPerServing>>;
  /**
   * True når alle linjer uten masse er «ikke aktuelt» for miljø (ellers er hver sum et minstemål,
   * uansett indikator).
   */
  massComplete: boolean;
  /**
   * Ingredienser som ikke er med i klimatallet, hver én gang: uten klimatall eller uten masse, og ikke
   * «ikke aktuelt». Lar visningen si hva som mangler.
   */
  missingClimateIngredientIds: string[];
  /** True bare hvis `massComplete` OG alle indikatorer er fullt dekket. */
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
  unit: EnvironmentUnit | "ctue_ecotox",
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
 * Har ingrediensen klimatall? Et avskogingsflagg eller en annen miljøindikator alene er ikke nok: da
 * teller ingrediensen 0 i rettens klimatall, uten at noen får beskjed (#750).
 */
export function hasClimateValue(evidence: EvidenceItem[], ingredientId: string): boolean {
  return findEnvironmentPerGram(evidence, ingredientId, "kg_co2e") !== undefined;
}

/**
 * Er miljø dekket for ingrediensen, i hull-oversikten, agentkøen og pipelinen? Det krever klimatall og
 * økotoksisitet. Mangler økotoksisiteten, vurderes den delen av skåren på de andre ingrediensene alene
 * (#801). Avskogingsrisiko følger av rubrikken i koden og er ikke noe en agent kan fylle, så den teller ikke.
 */
export function hasEnvironmentCoverage(evidence: EvidenceItem[], ingredientId: string): boolean {
  return (
    hasClimateValue(evidence, ingredientId) &&
    findEnvironmentPerGram(evidence, ingredientId, "ctue_ecotox") !== undefined
  );
}

/**
 * Estimerer miljømengder per porsjon for en oppskrift. Kaster aldri – manglende masse/bevis gir
 * delsummer og forklarende `caveats`, og senker dekningen.
 */
export function estimateRecipeEnvironmentPerServing(
  input: RecipeEnvironmentInput,
): RecipeEnvironmentPerServing {
  const { ingredientsById, evidenceByIngredientId } = input;
  const notApplicable = input.notApplicableIngredientIds ?? new Set<string>();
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
    let notApplicableLines = 0;
    for (const l of resolvedMassLines) {
      const perGram = findEnvironmentPerGram(
        evidenceByIngredientId.get(l.ingredientId) ?? [],
        l.ingredientId,
        unit,
      );
      if (perGram === undefined) {
        if (notApplicable.has(l.ingredientId)) notApplicableLines += 1;
        continue;
      }
      total += l.grams * perGram;
      contributingLines += 1;
    }
    if (contributingLines === 0) {
      allIndicatorsComplete = false;
      continue;
    }
    const complete = contributingLines + notApplicableLines === resolvedLines;
    if (!complete) allIndicatorsComplete = false;
    environmentPerServing[unit] = {
      amountPerServing: servings > 0 ? total / servings : 0,
      contributingLines,
      notApplicableLines,
      complete,
    };
  }

  // En linje uten masse gjør summen til et minstemål, med mindre miljø er «ikke aktuelt» for den.
  const massComplete = unresolvedMassLines.every((u) => notApplicable.has(u.ingredientId));

  const missingClimateIngredientIds = [
    ...new Set(
      [
        ...resolvedMassLines.filter(
          (l) => !hasClimateValue(evidenceByIngredientId.get(l.ingredientId) ?? [], l.ingredientId),
        ),
        ...unresolvedMassLines,
      ]
        .map((l) => l.ingredientId)
        .filter((id) => !notApplicable.has(id)),
    ),
  ];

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
    } else if (entry.notApplicableLines > 0) {
      caveats.push(
        `${unit}: ${entry.notApplicableLines} linje(r) er «ikke aktuelt» for miljø og bidrar 0.`,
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
    massComplete,
    missingClimateIngredientIds,
    complete: massComplete && allIndicatorsComplete,
    caveats,
  };
}
