import {
  Score,
  type EvidenceItem,
  type EvidenceValueUnit,
  type Ingredient,
  type Recipe,
  type ScoreFactor,
} from "@etisk-mat/domain";
import { FORMULA_VERSIONS } from "./versions";
import { resolveRecipeMassLines } from "./mass";
import { buildEffectiveRecipe } from "./subRecipeFlatten";
import {
  ADDED_SUGAR_PROXY_CONFIDENCE_FACTOR,
  HEALTH_V2_INSCOPE_WEIGHT_TOTAL,
  HEALTH_V2_NOT_SCORED,
  HEALTH_V2_NOT_SCORED_CAVEAT,
  MICRONUTRIENT_UNITS,
  computeHealthV2,
  type HealthV2Profile,
} from "./healthV2";
import { aggregateFoodGroupAlignment, mapFoodGroupAlignment } from "./foodGroupAlignment";
import { foodGroupRefinementFor } from "./foodGroupRefinements";

/**
 * Oppskriftens helseskår `health-recipe@1.2.1` (nutrient profiling). Bygger – som forslag 05 / ADR
 * 0037 og `health-recipe@1.1.0` – rettens helseprofil fra UNDERLIGGENDE, massevektede næringsdata
 * (aldri et naivt snitt av ingrediensskårer), og mater den gjennom NØYAKTIG de samme
 * delskår-avbildningene som ingrediensnivået (`computeHealthV2`). I tillegg beregnes per-porsjon-salt
 * der porsjonsgrunnlag finnes. Se docs/scoring/health-1.2.1.md og ADR 0100.
 *
 * Manglende masse/næringsdata holder ALDRI retten tilbake: den vises uansett, men skår/confidence
 * reflekterer hvor mye som faktisk er kildebelagt. Manglende næringsstoff antas ALDRI å være 0.
 */

const SCORE_FLOOR = 1;
const SCORE_CEIL = 100;

const COOKING_CAVEAT =
  "Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de " +
  "uprosesserte råvarene (vanntap/fettopptak, proteinendringer, stoffer dannet ved steking/grilling).";

const MISSING_DATA_CAVEAT =
  "Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence " +
  "reflekterer hvor mye som faktisk er kildebelagt.";

/** Per-100g-helsebevis for én enhet på én ingrediens (første treff vinner, som health-recipe@1.1.0). */
function nutrientPer100g(
  line: ResolvedLine,
  unit: EvidenceValueUnit,
): { value: number; evidenceId: string; confidence: number } | undefined {
  for (const ev of line.evidence) {
    if (ev.subjectType !== "ingredient" || ev.subjectId !== line.ingredient.id) continue;
    if (ev.dimension !== "health" || ev.valueBasis !== "per_100g") continue;
    if (ev.valueUnit !== unit || ev.value === undefined) continue;
    return { value: Math.max(0, ev.value), evidenceId: ev.id, confidence: ev.confidence };
  }
  return undefined;
}

interface ResolvedLine {
  ingredient: Ingredient;
  evidence: EvidenceItem[];
  massGrams: number;
}

export interface RecipeHealthV2Input {
  recipe: Recipe;
  ingredientsById: ReadonlyMap<string, Ingredient>;
  evidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>;
  /**
   * Valgfritt oppslag for underoppskrifter (ADR 0120). Når oppgitt, flates `subRecipeId`-linjer ut til
   * underoppskriftens egne, masse-skalerte ingredienslinjer FØR næringsprofilen aggregeres – så rettens
   * helseskår bygger på de faktiske råvarene (prinsipp 8). Uten oppslaget (eller uten subRecipeId-linjer)
   * er oppførselen identisk som før.
   */
  recipesById?: ReadonlyMap<string, Recipe>;
}

export interface RecipeHealthV2Options {
  computedAt?: string;
}

/** Alle enhetene rettens profil aggregeres for (samme sett som ingrediensnivået). */
const DISH_UNITS: readonly EvidenceValueUnit[] = [
  "kcal",
  "g_protein",
  "g_fat",
  "g_carbohydrate",
  "g_fiber",
  "g_saturated_fat",
  "g_salt",
  "g_total_sugar",
  "g_sugar",
  "g_added_sugar",
  ...MICRONUTRIENT_UNITS,
];

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

function avg(values: readonly number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, v) => sum + v, 0) / values.length;
}

interface DishUnitEntry {
  per100g: number;
  coveredMass: number;
  evidenceIds: string[];
  confidences: number[];
}

/**
 * Beregner `health-recipe@1.2.1`. Returnerer null bare hvis ingen masse kunne løses (ingen profil i
 * det hele tatt); ellers en Score med caveats og confidence som reflekterer dekningen.
 */
export function recipeHealthScoreV2(
  input: RecipeHealthV2Input,
  options: RecipeHealthV2Options = {},
): Score | null {
  const { ingredientsById, evidenceByIngredientId } = input;
  const computedAt = options.computedAt ?? new Date().toISOString();

  // Underoppskrift-utflating (ADR 0120): flat ut subRecipeId-linjer FØR næringsprofilen aggregeres.
  const flattened = input.recipesById
    ? buildEffectiveRecipe(input.recipe, { recipesById: input.recipesById, ingredientsById })
    : null;
  const recipe = flattened?.effectiveRecipe ?? input.recipe;
  const subRecipeCaveats = flattened?.caveats ?? [];

  const massLines = resolveRecipeMassLines(recipe, ingredientsById);
  const lines: ResolvedLine[] = [];
  for (const resolved of massLines.resolvedMassLines) {
    const ingredient = ingredientsById.get(resolved.ingredientId);
    if (!ingredient) continue;
    lines.push({
      ingredient,
      evidence: evidenceByIngredientId.get(ingredient.id) ?? [],
      massGrams: resolved.grams,
    });
  }
  const totalMass = lines.reduce((sum, line) => sum + line.massGrams, 0);
  if (totalMass <= 0) return null;
  const massCoverage = massLines.totalLines === 0 ? 0 : lines.length / massLines.totalLines;

  // Rettens massevektede per-100g-profil per enhet, normalisert mot DEKKET masse (ingen antatt null).
  const dish = new Map<EvidenceValueUnit, DishUnitEntry>();
  for (const unit of DISH_UNITS) {
    let totalGrams = 0;
    let coveredMass = 0;
    const evidenceIds: string[] = [];
    const confidences: number[] = [];
    for (const line of lines) {
      const hit = nutrientPer100g(line, unit);
      if (!hit) continue;
      totalGrams += (line.massGrams / 100) * hit.value;
      coveredMass += line.massGrams;
      evidenceIds.push(hit.evidenceId);
      confidences.push(hit.confidence);
    }
    if (coveredMass > 0) {
      dish.set(unit, {
        per100g: (totalGrams / coveredMass) * 100,
        coveredMass,
        evidenceIds,
        confidences,
      });
    }
  }
  if (dish.size === 0) return null;

  const presentUnits = new Set<EvidenceValueUnit>(dish.keys());
  const v = (unit: EvidenceValueUnit): number | undefined => dish.get(unit)?.per100g;
  const micros: Partial<Record<EvidenceValueUnit, number>> = {};
  for (const unit of MICRONUTRIENT_UNITS) {
    const value = v(unit);
    if (value !== undefined) micros[unit] = value;
  }
  const totalSugar = v("g_total_sugar") ?? v("g_sugar");

  // Per porsjon: salt per porsjon der porsjonsgrunnlag finnes. VIKTIG (Codex P2): `saltPer100g` er
  // allerede normalisert mot saltets DEKKEDE masse, ikke hele retten. Vi multipliserer derfor med
  // saltets dekkede masse (ikke total masse) og deler på servings, så vi får den FAKTISK kildebelagte
  // saltmengden per porsjon – uten å ekstrapolere salt til linjer som mangler saltdata.
  const servings = recipe.servings;
  const servingMassGrams = servings > 0 ? totalMass / servings : 0;
  const saltEntry = dish.get("g_salt");
  const saltPer100g = saltEntry?.per100g;
  const hasServingBasis = servings > 0 && servingMassGrams > 0;
  const saltPerServingG =
    hasServingBasis && saltPer100g !== undefined && saltEntry !== undefined
      ? (saltPer100g / 100) * (saltEntry.coveredMass / servings)
      : undefined;

  const profile: HealthV2Profile = {
    kcal: v("kcal"),
    proteinG: v("g_protein"),
    fatG: v("g_fat"),
    carbG: v("g_carbohydrate"),
    fiberG: v("g_fiber"),
    saturatedFatG: v("g_saturated_fat"),
    saltG: saltPer100g,
    totalSugarG: totalSugar,
    addedSugarG: v("g_added_sugar"),
    micros: Object.keys(micros).length > 0 ? micros : undefined,
    saltPerServingG,
  };

  // Matgruppe-delskåren D (kostråd-samsvar): massevektet over linjene (prinsipp 8), ADR 0108.
  const foodGroupAgg = aggregateFoodGroupAlignment(
    lines.map((line) => {
      const a = mapFoodGroupAlignment(
        line.ingredient.category,
        foodGroupRefinementFor(line.ingredient.id),
      );
      return { value: a.value, massGrams: line.massGrams, confidence: a.confidence };
    }),
    totalMass,
  );
  const foodGroup =
    foodGroupAgg.value !== null
      ? {
          value: foodGroupAgg.value,
          note: `massevektet kostråd-matgruppe-samsvar ${foodGroupAgg.value.toFixed(1)}/100 (massedekning ${(foodGroupAgg.coverage * 100).toFixed(0)} %)`,
          confidence: foodGroupAgg.confidence,
        }
      : null;

  const computation = computeHealthV2(profile, presentUnits, foodGroup);

  const factors: ScoreFactor[] = [];
  const usedEvidenceIds: string[] = [];
  const usedConfidences: number[] = [];
  const unitMassCoverages: number[] = [];
  const caveats: string[] = [COOKING_CAVEAT, MISSING_DATA_CAVEAT, ...subRecipeCaveats];
  if (massCoverage < 1) {
    caveats.push(
      `Ufullstendig masse: ${lines.length} av ${massLines.totalLines} linjer fikk masse; uløste linjer inngår ikke.`,
    );
  }

  for (const sub of computation.subscores) {
    if (sub.value === null) {
      caveats.push(`${sub.label}: ${sub.reason ?? "ikke tilgjengelig"}`);
      factors.push({
        label: sub.label,
        contribution: 0,
        weight: sub.weight / HEALTH_V2_INSCOPE_WEIGHT_TOTAL,
        evidenceIds: [],
        note: `Ikke tilgjengelig: ${sub.reason ?? ""}`,
      });
      continue;
    }
    const evidenceIds = sub.unitsUsed.flatMap((u) => dish.get(u)?.evidenceIds ?? []);
    const confidences = sub.unitsUsed.flatMap((u) => dish.get(u)?.confidences ?? []);
    // Matgruppe-delskåren D har ingen evidens-enheter; ta med klassifiseringssikkerhet + massedekning.
    if (sub.confidence !== undefined) {
      confidences.push(sub.confidence);
      unitMassCoverages.push(foodGroupAgg.coverage);
    }
    usedEvidenceIds.push(...evidenceIds);
    usedConfidences.push(...confidences);
    for (const u of sub.unitsUsed) {
      const entry = dish.get(u);
      if (entry) unitMassCoverages.push(totalMass > 0 ? entry.coveredMass / totalMass : 0);
    }
    const share = computation.availableWeight > 0 ? sub.weight / computation.availableWeight : 0;
    factors.push({
      label: sub.label,
      contribution: share * sub.value,
      value: sub.value,
      weight: sub.weight / HEALTH_V2_INSCOPE_WEIGHT_TOTAL,
      evidenceIds,
      note: `Delskår ${sub.value.toFixed(1)}/100 (rettens profil per 100 g: ${sub.note}); renormalisert andel ${(share * 100).toFixed(0)} %`,
    });
  }

  // Forklar hvilke næringsstoffer som ble brukt / manglet.
  const usedUnits = [...presentUnits];
  const missingCore = DISH_UNITS.filter(
    (u) =>
      !presentUnits.has(u) &&
      (
        [
          "g_protein",
          "g_fat",
          "g_carbohydrate",
          "g_fiber",
          "g_saturated_fat",
          "g_salt",
          "kcal",
        ] as EvidenceValueUnit[]
      ).includes(u),
  );
  caveats.push(`Næringsstoffer brukt: ${usedUnits.join(", ") || "ingen"}.`);
  if (missingCore.length > 0) caveats.push(`Manglet (kjernemakroer): ${missingCore.join(", ")}.`);
  if (
    !presentUnits.has("g_total_sugar") &&
    !presentUnits.has("g_sugar") &&
    !presentUnits.has("g_added_sugar")
  ) {
    caveats.push("Mangler sukkerdata for retten.");
  }
  if (computation.usedAddedSugarProxy) {
    caveats.push(
      "Tilsatt sukker mangler; totalt sukker brukt som svakere proxy (lavere confidence).",
    );
  }
  if (saltPerServingG === undefined) {
    const why = !hasServingBasis
      ? "mangler porsjonsgrunnlag (servings/masse)"
      : "mangler saltdata for retten";
    caveats.push(
      `Per-porsjon-komponenter er utelatt (${why}); kun per-100-g/per-100-kcal er brukt.`,
    );
  }

  // Confidence: dekning (mot 90) × snitt-bevis-confidence × proxy-straff × massedekning × per-enhet-massedekning.
  const coverage = computation.availableWeight / HEALTH_V2_INSCOPE_WEIGHT_TOTAL;
  const avgEvidenceConfidence = usedConfidences.length === 0 ? 0 : avg(usedConfidences);
  const proxyFactor = computation.usedAddedSugarProxy ? ADDED_SUGAR_PROXY_CONFIDENCE_FACTOR : 1;
  const confidence = clamp(
    coverage *
      avgEvidenceConfidence *
      proxyFactor *
      avg(unitMassCoverages) *
      (massCoverage > 0 ? massCoverage : 0),
    0,
    1,
  );
  if (coverage < 1)
    caveats.push("Vi har data for bare deler av næringsprofilen, så vurderingen er ufullstendig.");
  caveats.push(HEALTH_V2_NOT_SCORED_CAVEAT(HEALTH_V2_NOT_SCORED));
  caveats.push(
    "Heuristisk nutrient profiling – ikke en validert medisinsk helsevurdering. Terskler er foreløpige.",
  );

  const isExampleData = recipe.isExampleData || lines.some((line) => line.ingredient.isExampleData);
  if (isExampleData) caveats.push("Eksempeldata – ikke en reell vurdering.");

  return Score.parse({
    subjectType: "recipe",
    subjectId: recipe.id,
    dimension: "health",
    basis: "per_100g",
    value: clamp(computation.value, SCORE_FLOOR, SCORE_CEIL),
    confidence,
    formulaVersion: FORMULA_VERSIONS.healthRecipeV2,
    dataVersion: "health-recipe-nutrient-profile@1.3.0",
    computedAt,
    explanation: {
      summary: `Rettens helseskår (health-recipe@1.3.0, nutrient profiling + kostråd-matgruppe) fra massevektet næringsprofil per 100 g (${computation.availableWeight} av ${HEALTH_V2_INSCOPE_WEIGHT_TOTAL} databærende vektpoeng dekket).`,
      factors,
      evidenceIds: usedEvidenceIds,
      caveats,
    },
    isExampleData,
  });
}
