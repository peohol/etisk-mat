import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  adaptedLineText,
  adaptRecipe,
  availabilityProblems,
  canRescoreCandidate,
  describeAdaptation,
  type ExtractedRecipe,
  isAdaptationApplied,
  normalizeTitleKey,
  Recipe,
  type RecipeAdaptation,
  type RecipeCandidate,
} from "@etisk-mat/domain";
import { resolveIngredientMassGrams } from "@etisk-mat/scoring";
import { validateOrThrow } from "@etisk-mat/validation";
import {
  createFilePipelineStores,
  listCandidates,
  listImportedRecipes,
  loadAdaptations,
  loadSourceExtract,
  saveExtract,
  saveImportedRecipe,
  saveUsedStepDraft,
  saveWorkRecipe,
} from "./fileStores";
import { loadPipelineDbOverlay, withDbOverlay } from "./dbOverlay";
import type { CliResult } from "./pipelineCli";
import {
  adaptSource,
  saveNewIngredient,
  adaptationBasisProblems,
  type PipelineStores,
} from "./steps";

/**
 * Tilpasninger til norske varer på oppskrifter som er ferdige fra før (ADR 20270102-vftf). En side som ikke er hentet
 * ennå, tilpasses i uthentingen (`runExtractStep`). Begge bruker de samme filene i `data/pipeline/adaptations/`.
 */

interface PlannedAdaptation {
  recipe: Recipe;
  extract: ExtractedRecipe;
  sourceExtract: ExtractedRecipe;
}

/** Den tilpassede oppskriften, alt som må rettes i fila, eller `undefined` når tilpasningen alt er lagt inn. */
async function planAdaptation(
  baseDir: string,
  candidate: RecipeCandidate,
  recipe: Recipe,
  adaptation: RecipeAdaptation,
  { ingredients }: Pick<PipelineStores, "ingredients">,
): Promise<PlannedAdaptation | { problems: string[] } | undefined> {
  if (isAdaptationApplied(recipe, adaptation)) return undefined;
  const sourceExtract = await loadSourceExtract(baseDir, candidate.id);
  if (!sourceExtract) return { problems: ["Uthentingen fra kilden mangler."] };
  const sourceFile = path.join(baseDir, "work", candidate.id, "source.txt");
  const known = await Promise.all(
    recipe.ingredients.map(({ ingredientId }) => ingredients.getById(ingredientId)),
  );
  const source = adaptSource(
    sourceExtract,
    adaptation,
    existsSync(sourceFile) ? await readFile(sourceFile, "utf8") : "",
    [
      ...known.flatMap((ingredient) => (ingredient ? [ingredient.canonicalName] : [])),
      ...adaptation.changes.flatMap(({ lines }) => lines.map(({ name }) => name)),
    ],
  );
  const next = adaptRecipe(recipe, adaptation, {
    sourceTitle: sourceExtract.title,
    sourceLines: sourceExtract.ingredientLines,
    isFinished: true,
  });
  if ("problems" in source || "problems" in next) {
    return {
      problems: [source, next].flatMap((part) => ("problems" in part ? part.problems : [])),
    };
  }
  return { recipe: next.recipe, extract: source.extract, sourceExtract };
}

/**
 * Legger tilpasningen inn i en ferdig oppskrift, så den er klar til å skåres på nytt. Gir hva som må rettes, tomt når
 * den er lagt inn eller oppskriften ikke har noen. Da er ingenting skrevet.
 */
export async function applyAdaptation(
  baseDir: string,
  candidate: RecipeCandidate,
  adaptation: RecipeAdaptation | undefined,
  stores: PipelineStores,
  { dryRun = false }: { dryRun?: boolean } = {},
): Promise<{ outcome: "none" | "applied" } | { problems: string[] }> {
  const imported = (await listImportedRecipes(baseDir)).find(
    ({ candidateId }) => candidateId === candidate.id,
  );
  if (!adaptation || !imported) return { outcome: "none" };
  const planned = await planAdaptation(baseDir, candidate, imported.recipe, adaptation, stores);
  if (planned === undefined) return { outcome: "none" };
  const basis = await adaptationBasisProblems(adaptation, stores);
  const problems = [...basis, ...("problems" in planned ? planned.problems : [])];
  if (problems.length > 0 || "problems" in planned) return { problems };
  const recipe = validateOrThrow(Recipe, planned.recipe, "Recipe");
  if (dryRun) return { outcome: "applied" };
  await saveExtract(baseDir, candidate.id, planned.extract, planned.sourceExtract);
  await saveImportedRecipe(baseDir, {
    recipe,
    sourceIngredientLines: planned.extract.ingredientLines,
    candidateId: candidate.id,
  });
  await saveWorkRecipe(baseDir, candidate.id, recipe);
  await saveUsedStepDraft(baseDir, candidate.id, recipe);
  return { outcome: "applied" };
}

/** Lagrer ingrediensene tilpasningene trenger, og som vi ikke har. Et navn som er i bruk, er samme ingrediens. */
async function addNewIngredients(
  adaptations: Iterable<RecipeAdaptation>,
  stores: PipelineStores,
  dryRun: boolean,
): Promise<{ added: Set<string>; problems: string[] }> {
  const byName = new Map(
    (await stores.ingredients.listCanonical()).map(({ id, canonicalName }) => [
      normalizeTitleKey(canonicalName),
      id,
    ]),
  );
  const added = new Set<string>();
  const problems: string[] = [];
  for (const { id, name, category } of [...adaptations].flatMap((item) => item.newIngredients)) {
    const sameName = byName.get(normalizeTitleKey(name));
    if (sameName !== undefined && sameName !== id) {
      problems.push(`«${name}» finnes alt som ${sameName}. Bruk den.`);
    } else if (sameName === undefined && (await stores.ingredients.getById(id)) === undefined) {
      byName.set(normalizeTitleKey(name), id);
      added.add(id);
      if (!dryRun) {
        const now = (stores.now?.() ?? new Date()).toISOString();
        await saveNewIngredient({ id, name, category }, stores, now);
      }
    }
  }
  return { added, problems };
}

/** En fil kan også bare si hvilken oppskrift siden erstatter. Da følger retten kilden. */
const changesDish = ({ title, changes }: RecipeAdaptation): boolean =>
  title !== undefined || changes.length > 0;

/** Hvor mye de nye linjene regnes som, så den som kontrollerer, ser om en vekt er feil. */
async function weightsOf(
  { ingredients }: Pick<Recipe, "ingredients">,
  { changes }: RecipeAdaptation,
  stores: Pick<PipelineStores, "ingredients">,
): Promise<string[]> {
  const texts = new Set(changes.flatMap(({ lines }) => lines.map(adaptedLineText)));
  const weights: string[] = [];
  for (const line of ingredients) {
    const text = line.sourceLines?.find((source) => texts.has(source));
    const ingredient = text && (await stores.ingredients.getById(line.ingredientId));
    if (!ingredient || line.unspecifiedQuantity) continue;
    const { grams } = resolveIngredientMassGrams(line, ingredient);
    weights.push(
      `Regnes som: ${text} = ${grams === undefined ? "ukjent vekt, må avgjøres" : `${Math.round(grams)} g`}`,
    );
  }
  return weights;
}

/**
 * `pnpm pipeline adapt [--dry-run]`: kontrollerer alle tilpasningene mot kilden, oppretter de nye ingrediensene og viser
 * hva som blir endret. Oppskriftene endres først i kjøringen som bestilles når PR-en er ute.
 */
export async function handleAdapt(
  baseDir: string,
  { dryRun = false, now }: { dryRun?: boolean; now?: () => Date } = {},
): Promise<CliResult> {
  let adaptations: Map<string, RecipeAdaptation>;
  try {
    adaptations = await loadAdaptations(baseDir);
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
  const fileStores = createFilePipelineStores(baseDir, { now });
  // Vekter som ligger i databasen (kokt ris, stykkvekter), er de samme som i kjøringen.
  const stores = withDbOverlay(
    fileStores,
    adaptations.size > 0 ? await loadPipelineDbOverlay(fileStores.ingredients) : undefined,
  );
  const { added, problems } = await addNewIngredients(adaptations.values(), stores, dryRun);
  const candidates = new Map(
    (await listCandidates(baseDir)).map((entry) => [entry.fingerprint, entry]),
  );
  const imported = new Map(
    (await listImportedRecipes(baseDir)).map((entry) => [entry.candidateId, entry.recipe]),
  );
  const recipeIds = new Set([...imported.values()].map(({ id }) => id));
  const replacedBy = new Map(
    [...adaptations].flatMap(([fingerprint, { replaces }]) => {
      const recipe = imported.get(candidates.get(fingerprint)?.id ?? "");
      return recipe && replaces !== undefined ? [[recipe.id, replaces] as const] : [];
    }),
  );
  /** Erstatter oppskriften til slutt seg selv? Da ville alle i ringen blitt skjult. */
  const isCircular = (start: string): boolean => {
    const passed = new Set<string>();
    for (let id = replacedBy.get(start); id !== undefined; id = replacedBy.get(id)) {
      if (id === start) return true;
      if (passed.has(id)) return false;
      passed.add(id);
    }
    return false;
  };
  const availability = await stores.availability?.load();
  const lines: string[] = [];
  for (const [fingerprint, adaptation] of adaptations) {
    const candidate = candidates.get(fingerprint);
    const recipe = candidate && imported.get(candidate.id);
    const title = adaptation.title?.text ?? recipe?.title ?? adaptation.sourceUrl;
    const fail = (texts: string[]) => problems.push(...texts.map((text) => `${title}: ${text}`));
    fail(await adaptationBasisProblems(adaptation, stores, added));
    // Varen vi bytter til, må selv være lett å få.
    if (availability) {
      const replacements = adaptation.changes.flatMap(({ lines }) => lines);
      fail(availabilityProblems(replacements, availability));
    }
    const { replaces } = adaptation;
    if (replaces !== undefined && (replaces === recipe?.id || !recipeIds.has(replaces)))
      fail([`${replaces} er ikke en annen oppskrift vi har, så den kan ikke erstattes.`]);
    else if (recipe && isCircular(recipe.id))
      fail([`${replaces} erstatter selv denne oppskriften, så ingen av dem ville blitt vist.`]);
    if (!candidate || !recipe) {
      if (changesDish(adaptation) && !adaptation.steps)
        fail(["En side som ikke er hentet ennå, må ha steps."]);
      lines.push(
        `  - ${title}: ${changesDish(adaptation) ? "tilpasses" : "regnes som erstatning"} når siden hentes.`,
      );
      continue;
    }
    const planned = await planAdaptation(baseDir, candidate, recipe, adaptation, stores);
    if (planned === undefined) {
      lines.push(`  - ${title}: lagt inn.`);
    } else if ("problems" in planned) {
      fail(planned.problems);
    } else {
      const parsed = Recipe.safeParse(planned.recipe);
      if (!parsed.success)
        fail(parsed.error.issues.map(({ path, message }) => `${path.join(".")}: ${message}`));
      lines.push(
        canRescoreCandidate(candidate.status)
          ? `  - ${title}: klar til kjøring (${candidate.id}).`
          : `  - ${title}: legges inn når oppskriften er ferdig behandlet (${candidate.id}, nå ${candidate.status}).`,
        ...describeAdaptation(planned.recipe.adaptation!).map(({ text }) => `      ${text}`),
        ...(await weightsOf(planned.recipe, adaptation, stores)).map((text) => `      ${text}`),
      );
    }
  }
  if (problems.length > 0) {
    return {
      ok: false,
      message: ["Tilpasningene må rettes:", ...problems.map((text) => `  - ${text}`)].join("\n"),
    };
  }
  return {
    ok: true,
    message: [
      `Tilpasninger: ${adaptations.size}`,
      ...lines,
      ...(added.size > 0
        ? [`${dryRun ? "Ville opprettet" : "Opprettet"} ingredienser: ${[...added].join(", ")}`]
        : []),
    ].join("\n"),
  };
}
