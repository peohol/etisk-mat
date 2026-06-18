import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import {
  COMPLETION_FIELDS,
  Recipe,
  completionFieldKeysForDimension,
  type CompletionDimension,
  type CompletionFieldKey,
  type CompletionFoodCandidate,
  type EvidenceValueUnit,
  type Ingredient,
  type IngredientCompletionField,
  type IngredientCompletionTask,
} from "@etisk-mat/domain";
import { validateOrThrow } from "@etisk-mat/validation";
import { bestAutoMatch, type MatchableFood } from "@etisk-mat/matvaretabellen";
import { isEnvironmentDocumentedHole } from "@etisk-mat/impact";
import { kassalappPriceEvidenceByIngredientId } from "@etisk-mat/public-data";
import { assessIngredientReadiness } from "./ingredientReadiness";
import { listCandidates, listIngredientDrafts } from "./fileStores";
import type { PipelineStores } from "./steps";

/**
 * Utleder admin-review-køen for UFULLSTENDIGE INGREDIENSER (ADR 0099, slice 3b). Deterministisk –
 * ingen modellkall. Køen bygges fra to kilder (ADR 0099 §1):
 *   1. gate-rapporten (`assessIngredientReadiness`) på `blocked_on_ingredients`-kandidater, og
 *   2. ingrediens-utkast i `data/pipeline/ingredients/` uten næringsbevis (tomme `create_new`-sider).
 *
 * For hver ufullstendig ingrediens bygges en presis mangelliste med EKSAKTE felt (de ni
 * næringsenhetene, miljø-, pris- og tetthetsfeltene), Matvaretabellen-kandidater til ernærings-
 * radioen, og hvilke oppskrifter som holdes tilbake på grunn av ingrediensen.
 */

/** Hvilke `EvidenceValueUnit`-er som dekker hvert miljøfelt (ett treff er nok). */
const ENVIRONMENT_FIELD_UNITS: Partial<Record<CompletionFieldKey, readonly EvidenceValueUnit[]>> = {
  kg_co2e: ["kg_co2e"],
  m2_land: ["m2_land"],
  l_water_scarcity: ["l_water_scarcity", "l_water"],
  // Eutrofiering og forsuring buntes som ett felt (jf. environment@1.0.0) – ett av målene holder.
  eutrofiering_forsuring: ["g_po4e", "g_so2e"],
  biodiversity_risk: ["biodiversity_risk"],
};

function buildField(
  key: CompletionFieldKey,
  status: IngredientCompletionField["status"],
): IngredientCompletionField {
  const meta = COMPLETION_FIELDS[key];
  return { key, dimension: meta.dimension, label: meta.label, status };
}

/** Næringsfelt med status: «fylt» når det finnes et godkjent ernæringsbevis for enheten. */
function nutritionFields(presentUnits: ReadonlySet<EvidenceValueUnit>): IngredientCompletionField[] {
  return completionFieldKeysForDimension("ernæring").map((key) =>
    // Næringsfeltnøklene er navngitt som EvidenceValueUnit-ene (kcal, g_protein, …).
    buildField(key, presentUnits.has(key as EvidenceValueUnit) ? "fylt" : "mangler"),
  );
}

/** Miljøfelt med status. Dokumenterte hull (salt/pepper/krydder/urter, smør, vann) er N/A → utelates. */
function environmentFields(
  ingredient: Ingredient | undefined,
  presentUnits: ReadonlySet<EvidenceValueUnit>,
): IngredientCompletionField[] {
  if (ingredient !== undefined && isEnvironmentDocumentedHole(ingredient.canonicalName)) {
    return [];
  }
  return completionFieldKeysForDimension("miljø").map((key) => {
    const units = ENVIRONMENT_FIELD_UNITS[key] ?? [];
    const filled = units.some((unit) => presentUnits.has(unit));
    return buildField(key, filled ? "fylt" : "mangler");
  });
}

/** Prisfelt (kr/kg, Kassalapp): «fylt» når et committet prisbevis finnes for ingrediensen. */
function priceFields(ingredientId: string): IngredientCompletionField[] {
  const filled = kassalappPriceEvidenceByIngredientId.has(ingredientId);
  return completionFieldKeysForDimension("pris").map((key) => buildField(key, filled ? "fylt" : "mangler"));
}

/** Tetthetsfelt (g/ml): «fylt» når ingrediensen har en tetthet (for ts/ss/ml-omregning). */
function densityFields(ingredient: Ingredient | undefined): IngredientCompletionField[] {
  const filled = ingredient?.densityGramPerMl !== undefined;
  return completionFieldKeysForDimension("tetthet").map((key) =>
    buildField(key, filled ? "fylt" : "mangler"),
  );
}

/** Verdienheter (valueUnit) som finnes i en bevisbunt. */
function presentValueUnits(evidence: readonly { valueUnit?: EvidenceValueUnit }[]): Set<EvidenceValueUnit> {
  const units = new Set<EvidenceValueUnit>();
  for (const item of evidence) {
    if (item.valueUnit !== undefined) units.add(item.valueUnit);
  }
  return units;
}

/** Matvaretabellen-kandidater til ernærings-radioen, fra `bestAutoMatch().candidates`. */
function foodCandidates(foods: readonly MatchableFood[], name: string): CompletionFoodCandidate[] {
  return bestAutoMatch(foods, name).candidates.map((match) => ({
    foodId: match.foodId,
    foodName: match.foodName,
    score: match.score,
  }));
}

/** Bygger den fulle mangellista (alle anvendelige felt med status) for én ingrediens. */
async function buildTaskFields(
  ingredientId: string,
  ingredient: Ingredient | undefined,
  stores: Pick<PipelineStores, "evidence">,
): Promise<IngredientCompletionField[]> {
  const nutrition = await stores.evidence.nutritionFor(ingredientId);
  const environment = await stores.evidence.environmentFor(ingredientId);
  return [
    ...nutritionFields(presentValueUnits(nutrition)),
    ...environmentFields(ingredient, presentValueUnits(environment)),
    ...priceFields(ingredientId),
    ...densityFields(ingredient),
  ];
}

export interface DeriveCompletionQueueOptions {
  stores: PipelineStores;
  /** Matvaretabellen-katalog til kandidat-matchingen. Tom = ingen kandidater (offline `--list`). */
  foods?: readonly MatchableFood[];
}

/**
 * Utleder hele køen av {@link IngredientCompletionTask}. Forener tilbakeholdte oppskrifters
 * ufullstendige ingredienser med tomme ingrediens-utkast, og bygger én task per unike ingrediens.
 */
export async function deriveCompletionQueue(
  baseDir: string,
  options: DeriveCompletionQueueOptions,
): Promise<IngredientCompletionTask[]> {
  const { stores, foods = [] } = options;

  // Ufullstendige ingredienser fra tilbakeholdte oppskrifter + hvilke oppskrifter de blokkerer.
  const blockedRecipeIdsByIngredient = new Map<string, Set<string>>();
  const candidates = await listCandidates(baseDir);
  for (const candidate of candidates) {
    if (candidate.status !== "blocked_on_ingredients") continue;
    const recipePath = path.join(baseDir, "work", candidate.id, "recipe.json");
    if (!existsSync(recipePath)) continue;
    const recipe = validateOrThrow(Recipe, JSON.parse(await readFile(recipePath, "utf8")), "Recipe");
    const readiness = await assessIngredientReadiness(recipe, stores);
    for (const incomplete of readiness.incompleteIngredients) {
      const set = blockedRecipeIdsByIngredient.get(incomplete.ingredientId) ?? new Set<string>();
      set.add(recipe.id);
      blockedRecipeIdsByIngredient.set(incomplete.ingredientId, set);
    }
  }

  // Tomme ingrediens-utkast (create_new uten næringsbevis): med i køen selv om ingen oppskrift
  // refererer dem ennå (ADR 0099 §1). Vann er ernæringsmessig inert og hører ikke i køen.
  const incompleteIds = new Set(blockedRecipeIdsByIngredient.keys());
  for (const draft of await listIngredientDrafts(baseDir)) {
    if (draft.canonicalName.toLowerCase() === "vann") continue;
    const nutrition = await stores.evidence.nutritionFor(draft.id);
    if (nutrition.length === 0) incompleteIds.add(draft.id);
  }

  const tasks: IngredientCompletionTask[] = [];
  for (const ingredientId of [...incompleteIds].sort()) {
    const ingredient = await stores.ingredients.getById(ingredientId);
    const name = ingredient?.canonicalName ?? ingredientId;
    tasks.push({
      ingredientId,
      name,
      fields: await buildTaskFields(ingredientId, ingredient, stores),
      candidates: foodCandidates(foods, name),
      unknownUnits: [],
      blockedRecipeIds: [...(blockedRecipeIdsByIngredient.get(ingredientId) ?? [])].sort(),
    });
  }
  return tasks;
}

/** Antall felt med status «mangler», gruppert per dimensjon (for kortfattet listing). */
export function missingFieldSummary(task: IngredientCompletionTask): string {
  const counts = new Map<CompletionDimension, number>();
  for (const field of task.fields) {
    if (field.status !== "mangler") continue;
    counts.set(field.dimension, (counts.get(field.dimension) ?? 0) + 1);
  }
  if (counts.size === 0) return "ingen manglende felt";
  return [...counts.entries()].map(([dimension, count]) => `${count} ${dimension}`).join(", ");
}
