import { applyFlowSheet, flowSheetOf, type Recipe, StepFlowSheet } from "@etisk-mat/domain";
import { listImportedRecipes } from "./fileStores";
import { setRecipeField, type SetRecipeFieldResult } from "./setRecipeField";

const applied = ({ structuredSteps = [] }: Recipe, sheet: StepFlowSheet) =>
  applyFlowSheet(structuredSteps, sheet);

const hasUsableFlow = ({ structuredSteps = [] }: Pick<Recipe, "structuredSteps">): boolean =>
  flowSheetOf(structuredSteps) !== undefined;

/** Oppskriftene der appen ikke kan bruke ventetiden, fordi rekkefølgen mangler. */
export const listRecipesWithoutFlow = async (baseDir: string): Promise<string[]> =>
  (await listImportedRecipes(baseDir)).flatMap(({ recipe }) =>
    recipe.structuredSteps?.length && !hasUsableFlow(recipe) ? [recipe.id] : [],
  );

/**
 * `pnpm pipeline set-step-flow <fil>` (ADR 20270101-6wx4): setter rekkefølge, aktiv tid og tilsyn på stegene i oppskrifter
 * som alt er importert. Teksten, utstyret og skårene er uendret, så den gjelder fra neste utrulling uten «Gjør synlig».
 */
export const handleSetStepFlow = (
  baseDir: string,
  input: unknown,
  options: { dryRun?: boolean } = {},
): Promise<SetRecipeFieldResult> =>
  setRecipeField(
    baseDir,
    input,
    {
      what: "rekkefølge i stegene",
      schema: StepFlowSheet,
      problems: (recipe, sheet) => applied(recipe, sheet).problems,
      apply: (recipe, sheet) => {
        const result = applied(recipe, sheet);
        return "steps" in result ? { ...recipe, structuredSteps: result.steps } : recipe;
      },
      describe: ({ structuredSteps = [] }) =>
        `${structuredSteps.filter(({ flow }) => flow?.unattended).length} steg passer seg selv, ` +
        `${structuredSteps.filter(({ flow }) => flow?.flexible).length} kan gjøres tidligere`,
      summary: (recipes) => [
        `Oppskrifter med rekkefølge: ${recipes.filter(hasUsableFlow).length} av ${recipes.length}`,
      ],
    },
    options,
  );
