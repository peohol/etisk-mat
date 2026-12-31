import { z } from "zod";
import {
  NO_RECIPE_CATEGORIES,
  RECIPE_CATEGORY_DIMENSIONS,
  RecipeCategories,
  countRecipeCategories,
  hasServingRole,
  recipeCategoryGroups,
  type Recipe,
} from "@etisk-mat/domain";
import { setRecipeField, type SetRecipeFieldResult } from "./setRecipeField";

const CategoriesAndTags = RecipeCategories.extend({
  /** Erstatter de frie emneknaggene. Utelatt = behold dem som er der. */
  tags: z.array(z.string().min(1)).optional(),
})
  .strict()
  .refine((categories) => hasServingRole({ categories }), {
    message: "Minst én serveringsrolle er påkrevd.",
    path: ["servingRoles"],
  });

/** `pnpm pipeline set-categories <fil>` (#825): setter kategoriene på oppskrifter som alt er importert. */
export const handleSetCategories = (
  baseDir: string,
  input: unknown,
  options: { dryRun?: boolean } = {},
): Promise<SetRecipeFieldResult> =>
  setRecipeField(
    baseDir,
    input,
    {
      what: "kategorier",
      schema: CategoriesAndTags,
      apply: (recipe, { tags, ...categories }) => ({
        ...recipe,
        categories,
        ...(tags ? { tags } : {}),
      }),
      describe: ({ categories }) => describe(categories!),
      summary: (recipes) => {
        const missing = recipes.filter((recipe) => !hasServingRole(recipe)).map(({ id }) => id);
        return [
          "Fordelingen nå:",
          ...distribution(recipes),
          missing.length > 0
            ? `Fortsatt uten serveringsrolle: ${missing.join(", ")}`
            : "Alle oppskriftene har minst én serveringsrolle.",
        ];
      },
    },
    options,
  );

const describe = (categories: RecipeCategories): string =>
  recipeCategoryGroups(categories)
    .map((group) => `${group.label}: ${group.categories.map(({ label }) => label).join(", ")}`)
    .join(" · ");

function distribution(recipes: readonly Recipe[]): string[] {
  const counts = countRecipeCategories(recipes, NO_RECIPE_CATEGORIES);
  return RECIPE_CATEGORY_DIMENSIONS.map(({ key, label, categories }) => {
    const named = categories.map(({ id, label }) => `${label} ${counts[key][id] ?? 0}`);
    return `  ${label}: ${named.join(", ")}`;
  });
}
