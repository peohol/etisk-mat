import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  INGREDIENT_CATEGORY_LABELS_NB,
  hasEstimatedQuantityNote,
  lineFoodName,
  lineNoteText,
  quantityText,
} from "@etisk-mat/domain";
import type { Ingredient, IngredientCategory, Recipe, RecipeStep } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { loadPipelineReference } from "@/data/published-recipes";
import {
  substitutionsByRecipeId,
  resolveLineSubstitutions,
  type LineSubstitutionView,
} from "@/data/recipe-substitutions";
import { getLiveLineSubstitutions } from "@/lib/substitutions/live-substitutions";
import {
  resolveGlobalSubstitutions,
  type GlobalSubstitutionView,
} from "@/lib/preferences/global-substitutions";
import { loadPreferences } from "@/app/konto/preferences-actions";
import { fmtQty } from "@/lib/format-quantity";
import { portionCount } from "@/lib/format-servings";
import { publishedRecipes } from "@/lib/recipe-data";
import { buildLineUnitCycle } from "@/lib/recipe-line-units";
import { lowerFirst } from "@/lib/text";
import { resolveGuidedSteps } from "@/lib/guided-steps";
import { containerLabelsById, recipeEquipmentGroups } from "@/lib/step-containers";
import { isRecipeSlugVisible, loadRecipeVisibility } from "@/lib/recipe-visibility";
import { isCurrentUserAdmin } from "@/lib/supabase/admin-auth";
import { todayInNorway } from "@/lib/meal-calendar/dates";
import { loadCalendarSettings, plannedDishFor } from "@/lib/meal-calendar/server";
import { CookingMode } from "./CookingMode";
import type { GatherGroup } from "./CookingMode";

export const metadata: Metadata = {
  title: "Veiledet matlaging – Etisk mat",
};

// Synlighetsguarden (skjul/slett, ADR 0085) leses per forespørsel – siden må aldri prerendres/caches.
export const dynamic = "force-dynamic";

// Samme korpus som visningen (ADR 0071): publiserte pipeline-oppskrifter + Matvaretabellen-ingredienser
// (+ pipeline-utkast). Veiledningen må peke på den PUBLISERTE retten, ikke en eksempel-rett med samme
// slug (Codex P2, PR #165).
const published = loadPipelineReference();
const ingredientsById: ReadonlyMap<string, Ingredient> = new Map<string, Ingredient>([
  ...matvaretabellenImport.ingredients.map((ingredient) => [ingredient.id, ingredient] as const),
  ...published.ingredientDrafts.map((ingredient) => [ingredient.id, ingredient] as const),
]);

/** Mengden slik den skal veies og måles. Bare et valgt antall porsjoner avrunder tallene i oppskriften. */
function lineAmount(line: Recipe["ingredients"][number], scale: number): string | undefined {
  if (scale !== 1) {
    const option = buildLineUnitCycle(line, scale)[0];
    return option && `${quantityText(option.quantity, option.quantityMin, fmtQty)} ${option.label}`;
  }
  return line.displayQuantity !== undefined && line.displayUnit !== undefined
    ? `${quantityText(line.displayQuantity, line.displayQuantityMin)} ${line.countedUnit ?? line.displayUnit}`
    : undefined;
}

/** «Finn frem»-steget med mengdene for det valgte antallet porsjoner, så opplesingen sier det samme som lista. */
const withAmounts = (steps: readonly RecipeStep[], groups: readonly GatherGroup[]): RecipeStep[] =>
  steps.map((step) => {
    if (step.kind !== "gather_ingredients") return step;
    const items = groups
      .flatMap((group) => group.items)
      .map(({ quantity, name }) =>
        quantity ? `${quantity} ${lowerFirst(name)}` : lowerFirst(name),
      );
    return { ...step, text: `Finn frem følgende: ${items.join(", ")}.` };
  });

/**
 * Bygger «finn frem»-listen gruppert etter ingredienskategori (alle kryddere/grønnsaker/oljer samlet),
 * så brukeren slipper å løpe frem og tilbake på kjøkkenet.
 */
function buildGatherGroups(
  recipe: Recipe,
  scale: number,
  lineSubstitutions: ReadonlyMap<number, LineSubstitutionView>,
  globalSubstitutions: ReadonlyMap<number, GlobalSubstitutionView>,
): GatherGroup[] {
  const byCategory = new Map<IngredientCategory, GatherGroup["items"]>();
  recipe.ingredients.forEach((line, position) => {
    const ingredient = ingredientsById.get(line.ingredientId);
    const category: IngredientCategory = ingredient?.category ?? "annet";
    const name = lineFoodName(line, ingredient?.canonicalName ?? line.ingredientId);
    // Uspesifisert mengde (ADR 0054): linjen vises uten mengde. Telt delenhet (ADR 0099): vis
    // «fedd»/«skive» i stedet for «stk».
    const amount = lineAmount(line, scale);
    const quantity = amount && `${hasEstimatedQuantityNote(line) ? "ca. " : ""}${amount}`;
    const substitutions = lineSubstitutions.get(position);
    const globalSubstitution = globalSubstitutions.get(position);
    const items = byCategory.get(category) ?? [];
    items.push({
      position,
      name,
      quantity,
      note: lineNoteText(line),
      ...(substitutions !== undefined ? { substitutions } : {}),
      ...(globalSubstitution !== undefined ? { globalSubstitution } : {}),
    });
    byCategory.set(category, items);
  });

  return [...byCategory.entries()]
    .map(([category, items]) => ({
      categoryLabel: INGREDIENT_CATEGORY_LABELS_NB[category],
      items: [...items].sort((a, b) => a.name.localeCompare(b.name, "nb")),
    }))
    .sort((a, b) => a.categoryLabel.localeCompare(b.categoryLabel, "nb"));
}

export default async function CookPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ rett?: string | string[] }>;
}) {
  const [{ slug }, { rett }] = await Promise.all([params, searchParams]);
  // Inkluderer oppskrifter admin har godkjent i appen (ADR 0082), så veiledet matlaging finner dem.
  const recipe = (await publishedRecipes()).find((candidate) => candidate.slug === slug);
  if (recipe === undefined) {
    notFound();
  }

  // Skjulte/slettede oppskrifter (admin-overlegg, ADR 0085) er ikke offentlig tilgjengelige.
  // Admin slipper gjennom for SKJULTE (ADR 0152) – de kan prøve veiledningen mens oppskriften er
  // skjult. Permanent slettede er borte for alle.
  const visibility = await loadRecipeVisibility();
  if (visibility.deleted.has(slug)) notFound();
  if (!isRecipeSlugVisible(slug, visibility) && !(await isCurrentUserAdmin())) {
    notFound();
  }

  // Autoritative lagrede steg (ADR 0104) når de finnes – samme steg visningen bruker – ellers utledet.
  const steps = resolveGuidedSteps(recipe);
  // Linjenivå-substitusjoner (ADR 0124): foretrekk ekte DB-substitusjoner; fall tilbake til
  // eksempeldata når databasen ikke har noen for oppskriften. Navn løst mot korpuset.
  const liveSubstitutions = await getLiveLineSubstitutions(recipe.id);
  const lineSubstitutions =
    liveSubstitutions ??
    resolveLineSubstitutions(
      substitutionsByRecipeId.get(recipe.id) ?? [],
      (ingredientId) => ingredientsById.get(ingredientId)?.canonicalName ?? ingredientId,
    );

  // Brukerens GLOBALE bytteregler (ADR 0045/0146) anvendt på «finn frem»-lista – brukervalg, ikke
  // kildebelagt. Fra innlogget brukers serverlagrede preferanser (no-op for anonyme). Kategori løses
  // mot korpuset, som ellers i denne fila.
  const userPrefs = await loadPreferences();
  const globalSubstitutions = resolveGlobalSubstitutions(
    recipe.ingredients.map((line) => ({
      ingredientId: line.ingredientId,
      category: ingredientsById.get(line.ingredientId)?.category,
    })),
    userPrefs?.ingredients.substitutions,
    (ingredientId) => ingredientsById.get(ingredientId)?.canonicalName ?? ingredientId,
  );

  // Dagen låses når matlagingen starter, så en middag som blir ferdig etter midnatt, hører til riktig dag.
  const plannedDish = await plannedDishFor(recipe.id, [rett].flat()[0]);
  const settings = plannedDish && (await loadCalendarSettings());
  const servings = plannedDish?.portions.servings ?? recipe.servings;
  const gatherGroups = buildGatherGroups(
    recipe,
    servings / recipe.servings,
    lineSubstitutions,
    globalSubstitutions,
  );

  return (
    <CookingMode
      recipeSlug={recipe.slug}
      recipeTitle={recipe.title}
      steps={servings === recipe.servings ? steps : withAmounts(steps, gatherGroups)}
      portionsNote={
        servings === recipe.servings
          ? undefined
          : `Lista er regnet for ${portionCount(servings)}. Står det mengder i teksten til et steg, gjelder de ${portionCount(recipe.servings)}.`
      }
      gatherGroups={gatherGroups}
      equipmentGroups={recipeEquipmentGroups(recipe.equipment, steps)}
      containerLabelsById={containerLabelsById(steps)}
      planned={
        plannedDish && {
          dishId: plannedDish.id,
          recipeId: recipe.id,
          cookedOn: todayInNorway(),
          recipeTitle: recipe.title,
          recipeServings: recipe.servings,
          tracksCooking: settings?.tracksCooking === true,
        }
      }
    />
  );
}
