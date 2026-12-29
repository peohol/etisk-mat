import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { applyStepDraft, ExtractedRecipe, Recipe, StepDraft } from "@etisk-mat/domain";
import { validateOrThrow } from "@etisk-mat/validation";
import { listImportedRecipes, type ImportedRecipeFile } from "./fileStores";
import { computeRecipeScores, type PipelineStores } from "./steps";

/** Ferdige utkast til fremgangsmåten (`StepDraft`, ADR 20261229-st09): lesing og kontroll. */

const DRAFT_DIR = "step-drafts";

export const stepDraftPath = (baseDir: string, recipeId: string): string =>
  path.join(baseDir, DRAFT_DIR, `${recipeId}.json`);

/** Oppskriftene det ligger et utkast til. */
export async function listStepDraftIds(baseDir: string): Promise<string[]> {
  const dir = path.join(baseDir, DRAFT_DIR);
  if (!existsSync(dir)) return [];
  return (await readdir(dir))
    .filter((file) => file.endsWith(".json"))
    .map((file) => file.slice(0, -".json".length))
    .sort();
}

/**
 * Blir skårene de samme? Kjøringen av et utkast regner dem ikke på nytt, så dette må være sikkert. Med en ny linje uten mengde synker
 * dekningen litt, slik den gjør for alle slike linjer (ADR 0054), så da sammenlignes bare verdiene.
 */
async function keepsScores(before: Recipe, after: Recipe, stores: PipelineStores) {
  const sameLines = before.ingredients.length === after.ingredients.length;
  const [old, next] = await Promise.all(
    [before, after].map(async (recipe) => {
      const { result } = await computeRecipeScores(recipe, stores, before.updatedAt);
      const { health, environment, welfare, ethics } = result;
      return JSON.stringify(
        [health, environment, welfare.assessed ? welfare.score : null, ethics].map(
          (score) => score && [score.value, sameLines && score.confidence],
        ),
      );
    }),
  );
  return old === next;
}

/** Oppskriften med utkastet lagt inn, eller alt som må rettes i utkastet. Lagrer ingenting. */
export async function readStepDraft(
  baseDir: string,
  recipeId: string,
  stores: PipelineStores,
): Promise<{ imported: ImportedRecipeFile; recipe: Recipe } | { problems: string[] }> {
  const parsed = StepDraft.safeParse(
    JSON.parse(await readFile(stepDraftPath(baseDir, recipeId), "utf8")),
  );
  if (!parsed.success) {
    return {
      problems: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    };
  }
  const draft = parsed.data;
  if (draft.recipeId !== recipeId) return { problems: [`Fila må hete ${draft.recipeId}.json.`] };
  const imported = (await listImportedRecipes(baseDir)).find(
    ({ recipe }) => recipe.id === recipeId,
  );
  if (!imported) return { problems: ["Oppskriften finnes ikke i data/pipeline/recipes/."] };

  const workFile = (name: string) => path.join(baseDir, "work", imported.candidateId, name);
  const readIfExists = async (name: string) =>
    existsSync(workFile(name)) ? await readFile(workFile(name), "utf8") : undefined;
  const extractText = await readIfExists("extract.json");
  const extract = extractText && ExtractedRecipe.parse(JSON.parse(extractText));

  const names = new Map<string, string>();
  for (const { ingredientId } of [...imported.recipe.ingredients, ...draft.restore]) {
    const name = (await stores.ingredients.getById(ingredientId))?.canonicalName;
    if (name !== undefined) names.set(ingredientId, name);
  }
  const applied = applyStepDraft(imported.recipe, draft, {
    source: (await readIfExists("source.txt")) ?? "",
    ...(extract ? { extractedTexts: [...extract.steps, ...extract.ingredientLines] } : {}),
    ingredientName: (id) => names.get(id),
  });
  if (!("recipe" in applied)) return applied;
  const recipe = validateOrThrow(Recipe, applied.recipe, "Recipe");
  return (await keepsScores(imported.recipe, recipe, stores))
    ? { imported, recipe }
    : { problems: ["Endringene på linjene flytter skårene. Slikt rettes i agentkøen, ikke her."] };
}
