import {
  applyRecipeOverride,
  stableJson,
  type Recipe,
  type RecipeIngredient,
  type RecipeOverride,
} from "@etisk-mat/domain";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { canonicalIngredientIdFor } from "./ingredientLookup";
import type { AgentApiPorts } from "./ports";

const toStorageId = createFixtureIdToUuidMapper();

/** Feltene en redaktørendring kan endre (ADR 0132/0152). */
const OVERRIDABLE_FIELDS = [
  "ingredients",
  "structuredSteps",
  "steps",
  "preparationSteps",
  "cookingSteps",
  "equipment",
  "title",
  "description",
  "servings",
  "totalTimeMinutes",
] as const satisfies ReadonlyArray<keyof Recipe>;

/** Om en redaktørendring gjelder oppskriften, og hva den endret. */
export type EditorOverrideInfo =
  | null
  | { unavailable: true; note: string }
  | {
      note: string;
      changedFields: Array<(typeof OVERRIDABLE_FIELDS)[number]>;
      /** Ingredienslinjene uten redaktørendringen. */
      ingredientsBeforeOverride: RecipeIngredient[];
    };

/**
 * Linjene med id-ene agentene ser: ingrediensen på den ene ingrediens-id-en (#608), også når databasen har
 * lagret den på sin UUID, og en underoppskrift på databasens oppskrifts-id, som `get_recipe` bruker.
 */
function withAgentIds(
  ports: AgentApiPorts,
  lines: readonly RecipeIngredient[],
): RecipeIngredient[] {
  return lines.map((line) => ({
    ...line,
    ingredientId: canonicalIngredientIdFor(ports, line.ingredientId),
    ...(line.subRecipeId !== undefined ? { subRecipeId: toStorageId(line.subRecipeId) } : {}),
  }));
}

/**
 * Oppskriften slik leseren får den: redaktørendringen lagt på med samme regel som nettstedet
 * (`applyRecipeOverride`), og `editorOverride` som sier fra om den. Uten dette kontrollerte agentene en
 * annen oppskrift enn den som vises (#649). Kan endringene ikke leses, sier svaret det, i stedet for å
 * gi den uendrede oppskriften som om den gjaldt.
 */
export async function effectiveRecipeForAgent(
  ports: AgentApiPorts,
  stored: Recipe,
): Promise<Recipe & { editorOverride: EditorOverrideInfo }> {
  const recipe = { ...stored, ingredients: withAgentIds(ports, stored.ingredients) };
  let overrides: RecipeOverride[];
  try {
    overrides = await ports.content.listRecipeOverrides();
  } catch {
    return {
      ...recipe,
      editorOverride: {
        unavailable: true,
        note: "Redaktørendringene kunne ikke leses. Nettstedet kan vise andre linjer enn dette. Prøv igjen.",
      },
    };
  }
  const override = overrides.find((candidate) => toStorageId(candidate.recipeId) === recipe.id);
  if (!override) return { ...recipe, editorOverride: null };

  const effective = applyRecipeOverride(recipe, {
    ...override,
    ingredients: withAgentIds(ports, override.ingredients),
  });
  return {
    ...effective,
    editorOverride: {
      note: "Redaktøren har endret oppskriften. Feltene viser versjonen leseren får.",
      changedFields: OVERRIDABLE_FIELDS.filter(
        (field) => stableJson(effective[field] ?? null) !== stableJson(recipe[field] ?? null),
      ),
      ingredientsBeforeOverride: recipe.ingredients,
    },
  };
}
