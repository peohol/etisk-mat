import "server-only";
import path from "node:path";
import { INGREDIENT_CATEGORY_LABELS_NB, Recipe, type EntityImageType } from "@etisk-mat/domain";
import { loadCatalogReadiness } from "@etisk-mat/repository";
import { resolveIngredientStorageId } from "@/data/ingredient-id-bridge";
import { loadIngredientCatalogue, loadIngredientNames } from "@/data/ingredient-catalogue";
import { aliasesFor } from "@/data/ingredients";
import { selectPublishedNotLive } from "@/data/live-catalog-status";
import { findPipelineDir, loadPipelineAdminData, readJsonFile } from "@/data/pipeline-admin";
import { ingredientUsageByStorage } from "@/lib/ingredient-admin-data";
import { publishedRecipeViews } from "@/lib/recipe-data";
import { isRecipeSlugVisible, loadRecipeVisibility } from "@/lib/recipe-visibility";

/**
 * Oppskriftene og ingrediensene som kan ha et bilde: synlige oppskrifter, oppskrifter som er klare til å
 * gjøres synlige, og ingrediensene på nettsiden. Felles for bildeverktøyene og bildesiden i admin (#812).
 */
export interface ImageSubjectEntry {
  type: EntityImageType;
  id: string;
  name: string;
  /** Lenken til siden der bildet vises. Mangler for en oppskrift som ikke er synlig ennå. */
  href?: string;
  /** Antall oppskrifter ingrediensen er brukt i. 0 for oppskrifter. */
  usage: number;
  /** Kort beskrivelse til bildegeneratoren. */
  context: string;
}

const MAX_CONTEXT_INGREDIENTS = 15;

function recipeContext(description: string | undefined, ingredientNames: string[]): string {
  const names = [...new Set(ingredientNames)].slice(0, MAX_CONTEXT_INGREDIENTS);
  return [
    description?.trim() ?? "",
    names.length > 0 ? `Ingredienser i retten: ${names.join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export async function loadImageSubjects(): Promise<ImageSubjectEntry[]> {
  const [views, visibility, ingredients, usage, nameOf] = await Promise.all([
    publishedRecipeViews(),
    loadRecipeVisibility(),
    loadIngredientCatalogue(),
    ingredientUsageByStorage(),
    loadIngredientNames(),
  ]);

  const recipes = views
    .filter((view) => isRecipeSlugVisible(view.slug, visibility))
    .map((view): ImageSubjectEntry => ({
      type: "recipe",
      id: view.id,
      name: view.title,
      href: `/oppskrifter/${view.slug}`,
      usage: 0,
      context: recipeContext(
        view.description,
        view.ingredients.map((line) => line.name),
      ),
    }));

  const pipelineDir = findPipelineDir();
  const upcoming = selectPublishedNotLive(
    loadPipelineAdminData().candidates,
    loadCatalogReadiness(pipelineDir),
    { versions: new Map(views.map((view) => [view.id, view.updatedAt])), visibility },
  ).map(({ recipeId, title }): ImageSubjectEntry => {
    const file = Recipe.safeParse(
      pipelineDir && readJsonFile(path.join(pipelineDir, "recipes", `${recipeId}.json`)),
    );
    const names = file.success
      ? file.data.ingredients.map((line) => nameOf(line.ingredientId))
      : [];
    return {
      type: "recipe",
      id: recipeId,
      name: title,
      usage: 0,
      context: recipeContext(file.success ? file.data.description : undefined, names),
    };
  });

  return [
    ...recipes,
    ...upcoming,
    ...ingredients.map((ingredient): ImageSubjectEntry => {
      const aliases = aliasesFor(ingredient.id).map((alias) => alias.alias);
      return {
        type: "ingredient",
        id: ingredient.id,
        name: ingredient.canonicalName,
        href: `/ingredienser/${ingredient.slug}`,
        usage: usage.get(resolveIngredientStorageId(ingredient.id)) ?? 0,
        context: [
          `Kategori: ${INGREDIENT_CATEGORY_LABELS_NB[ingredient.category]}.`,
          aliases.length > 0 ? `Kalles også ${aliases.join(", ")}.` : "",
        ]
          .filter(Boolean)
          .join(" "),
      };
    }),
  ];
}
