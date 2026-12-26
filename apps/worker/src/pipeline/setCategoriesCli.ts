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
import { listImportedRecipes, saveRecipeAndWorkCopy } from "./fileStores";

/**
 * `pnpm pipeline set-categories <fil>` (#825): setter kategoriene på oppskrifter som alt er importert, i
 * oppskriftsfila og arbeidskopien samtidig, så de overlever en ny kjøring. Alt valideres først; er én verdi
 * ugyldig, skrives ingenting.
 */
const CategoryFile = z.record(
  RecipeCategories.extend({
    /** Erstatter de frie emneknaggene. Utelatt = behold dem som er der. */
    tags: z.array(z.string().min(1)).optional(),
  })
    .strict()
    .refine((categories) => hasServingRole({ categories }), {
      message: "Minst én serveringsrolle er påkrevd.",
      path: ["servingRoles"],
    }),
);

export interface SetCategoriesResult {
  ok: boolean;
  message: string;
}

export async function handleSetCategories(
  baseDir: string,
  input: unknown,
  options: { dryRun?: boolean } = {},
): Promise<SetCategoriesResult> {
  const parsed = CategoryFile.safeParse(input);
  if (!parsed.success) {
    return failed(
      parsed.error.issues.map(({ path, message }) => `${path.join(".") || "fila"}: ${message}`),
    );
  }
  const imported = new Map(
    (await listImportedRecipes(baseDir)).map((entry) => [entry.recipe.id, entry]),
  );
  const unknown = Object.keys(parsed.data).filter((id) => !imported.has(id));
  if (unknown.length > 0) {
    return failed(unknown.map((id) => `${id}: finnes ikke i data/pipeline/recipes/`));
  }

  const lines: string[] = [];
  for (const [id, { tags, ...categories }] of Object.entries(parsed.data)) {
    const { recipe, candidateId } = imported.get(id)!;
    const next: Recipe = { ...recipe, categories, ...(tags ? { tags } : {}) };
    if (!options.dryRun) await saveRecipeAndWorkCopy(baseDir, candidateId, next);
    imported.set(id, { ...imported.get(id)!, recipe: next });
    lines.push(`  - ${recipe.title}: ${describe(categories)}`);
  }
  const all = [...imported.values()].map(({ recipe }) => recipe);
  const missing = all.filter((recipe) => !hasServingRole(recipe)).map(({ id }) => id);
  return {
    ok: true,
    message: [
      `${options.dryRun ? "TØRRKJØRING – ville satt" : "Satte"} kategorier på ${lines.length} oppskrift(er):`,
      ...lines,
      "Fordelingen nå:",
      ...distribution(all),
      missing.length > 0
        ? `Fortsatt uten serveringsrolle: ${missing.join(", ")}`
        : "Alle oppskriftene har minst én serveringsrolle.",
      "Neste: pnpm sync:reference, og commit begge deler.",
    ].join("\n"),
  };
}

const failed = (problems: string[]): SetCategoriesResult => ({
  ok: false,
  message: ["Ingenting ble skrevet:", ...problems.map((problem) => `  - ${problem}`)].join("\n"),
});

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
