import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  additionWeighing,
  INGREDIENT_CATEGORY_LABELS_NB,
  portionWeighing,
  preparationSpan,
  withPresentedDetails,
} from "@etisk-mat/domain";
import type { Ingredient, IngredientCategory, QuantityMode, RecipeStep } from "@etisk-mat/domain";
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
import { cookChoices, cookedServings, cookedTargetKcal } from "@/lib/cook-link";
import { defaultTargetKcal, recipeScale } from "@/lib/personal-portion";
import { portionCount } from "@/lib/format-servings";
import {
  lineNameFor,
  measuredAmountText,
  shownQuantities,
  type ShownQuantities,
} from "@/lib/practical-quantities";
import { publishedRecipeViewBySlug, publishedRecipes, type RecipeView } from "@/lib/recipe-data";
import { resolveGuidedSteps } from "@/lib/guided-steps";
import { recipeEquipmentGroups } from "@/lib/step-containers";
import { isRecipeSlugVisible, loadRecipeVisibility } from "@/lib/recipe-visibility";
import { isCurrentUserAdmin } from "@/lib/supabase/admin-auth";
import { todayInNorway } from "@/lib/meal-calendar/dates";
import { loadCalendarSettings, loadSidesToShow, plannedDishFor } from "@/lib/meal-calendar/server";
import type { MealPart } from "@/lib/meal-calendar/sides";
import { wordList } from "@/lib/text";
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

/** «Finn frem»-steget med innholdet i lista, så opplesingen sier det samme som skjermen viser. */
const withGatherList = (
  steps: readonly RecipeStep[],
  groups: readonly GatherGroup[],
): RecipeStep[] =>
  steps.map((step) => {
    if (step.kind !== "gather_ingredients") return step;
    const items = groups
      .flatMap((group) => group.items)
      .map(({ quantity, name, optional }) =>
        [quantity, name, optional ? "(valgfritt)" : undefined].filter(Boolean).join(" "),
      );
    return { ...step, text: `Finn frem følgende: ${items.join(", ")}.` };
  });

/**
 * Bygger «finn frem»-listen gruppert etter ingredienskategori (alle kryddere/grønnsaker/oljer samlet),
 * så brukeren slipper å løpe frem og tilbake på kjøkkenet.
 */
function buildGatherGroups(
  view: RecipeView,
  shown: ShownQuantities,
  weighings: readonly (string | undefined)[],
  lineSubstitutions: ReadonlyMap<number, LineSubstitutionView>,
  globalSubstitutions: ReadonlyMap<number, GlobalSubstitutionView>,
): GatherGroup[] {
  const byCategory = new Map<IngredientCategory, GatherGroup["items"]>();
  view.ingredients.forEach((line, position) => {
    const weighing = weighings[position];
    const substitutions = lineSubstitutions.get(position);
    const globalSubstitution = globalSubstitutions.get(position);
    const items = byCategory.get(line.category) ?? [];
    items.push({
      position,
      name: lineNameFor(line, shown.lines[position]!.options[0]),
      quantity: measuredAmountText(line, shown.lines[position]!),
      note: [shown.noteOf(position), weighing].filter(Boolean).join(", ") || undefined,
      optional: line.optional,
      ...(substitutions !== undefined ? { substitutions } : {}),
      ...(globalSubstitution !== undefined ? { globalSubstitution } : {}),
    });
    byCategory.set(line.category, items);
  });

  return [...byCategory.entries()]
    .map(([category, items]) => ({
      categoryLabel: INGREDIENT_CATEGORY_LABELS_NB[category],
      items: [...items].sort((a, b) => a.name.localeCompare(b.name, "nb")),
    }))
    .sort((a, b) => a.categoryLabel.localeCompare(b.categoryLabel, "nb"));
}

/** «Server med 220 g ris (veid tørr) og 4 gulrøtter.» Står øverst, så tilbehøret kan settes i gang i tide. */
function sidesNote(
  { additions, view }: MealPart,
  scale: number,
  quantityMode: QuantityMode | undefined,
): string {
  const { lines } = shownQuantities(view, scale, quantityMode);
  const names = additions.map((addition, index) => {
    const amount = measuredAmountText(view.ingredients[index]!, lines[index]!);
    const weighing = amount && additionWeighing(addition);
    return [amount, addition.label, weighing && `(${weighing})`].filter(Boolean).join(" ");
  });
  return `Server med ${wordList(names)}.`;
}

export default async function CookPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  // Inkluderer oppskrifter admin har godkjent i appen (ADR 0082), så veiledet matlaging finner dem.
  const recipe = (await publishedRecipes()).find((candidate) => candidate.slug === slug);
  const view = await publishedRecipeViewBySlug(slug);
  if (recipe === undefined || !view) {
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
  const calendarDishId = [query.rett].flat()[0];
  const plannedDish = await plannedDishFor(recipe.id, calendarDishId);
  const settings = plannedDish && (await loadCalendarSettings());
  const chosen = cookChoices(query);
  const servings = cookedServings(
    chosen,
    plannedDish && {
      servings: plannedDish.portions.servings,
      isOpenedFromCalendar: plannedDish.id === calendarDishId,
    },
    recipe.servings,
  );
  const targetKcal = cookedTargetKcal(chosen, defaultTargetKcal(userPrefs?.recipeFilters));
  const plannedSides = plannedDish && (await loadSidesToShow([plannedDish], userPrefs));
  const sides = plannedSides && plannedSides.sidesOf(plannedDish);
  // Et kcal-mål gjelder måltidet som er planlagt, som i forslaget og på handlelista.
  const portion = plannedSides && plannedSides.portionOf(plannedDish);
  const scale = recipeScale({ ...view, ...portion }, servings, targetKcal);
  const quantityMode = chosen.quantityMode ?? userPrefs?.recipeFilters.quantityMode;
  const shown = shownQuantities(view, scale, quantityMode);
  const gatherGroups = buildGatherGroups(
    view,
    shown,
    recipe.ingredients.map(portionWeighing),
    lineSubstitutions,
    globalSubstitutions,
  );

  return (
    <CookingMode
      recipeSlug={recipe.slug}
      recipeTitle={recipe.title}
      steps={withGatherList(shown.steps(withPresentedDetails(steps)), gatherGroups)}
      portionsNote={
        [
          servings === recipe.servings
            ? undefined
            : `Mengdene er regnet for ${portionCount(servings)}.`,
          sides && sidesNote(sides, scale, quantityMode),
        ]
          .filter(Boolean)
          .join(" ") || undefined
      }
      gatherGroups={gatherGroups}
      preparation={preparationSpan(steps)}
      equipmentGroups={recipeEquipmentGroups(recipe.equipment, steps)}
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
