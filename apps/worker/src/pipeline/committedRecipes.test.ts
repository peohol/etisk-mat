import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { RecipeStep } from "@etisk-mat/domain";
import {
  adaptationText,
  availabilityOfLine,
  normalizeSourceUrlKey,
  detectMissingServingsReviewIssues,
  detectRecipeShapeReviewIssues,
  coatingProblem,
  detectUncertainCoatingReviewIssues,
  detectUncertainEdibleWeightReviewIssues,
  ExtractedRecipe,
  Ingredient,
  hasChickenFilletWeight,
  hasEstimatedQuantityNote,
  hasPackageWeightNote,
  inventedStepNumbers,
  isBeforeRecipeImport,
  isResolvedSourceShare,
  lineWeightIncludesLiquid,
  quantitiesNotInSource,
  Recipe,
  RecipeCandidate,
  ReviewIssue,
  sourceServings,
  stepQuantityProblems,
  textsWithNumbersNotInSource,
  temperaturesNotInCelsius,
  timesAndTemperaturesNotIn,
  unsupportedTotalTimeReason,
  withCookingWaterFromSteps,
  withLiquidFromSteps,
  withWeightsFromSourceRange,
  withoutEstimatedPieceMass,
  withServingsOrigin,
  withSourceOptional,
} from "@etisk-mat/domain";
import {
  ediblePartFor,
  findPipelineIngredient,
  matvaretabellenImport,
} from "@etisk-mat/matvaretabellen";
import { resolveIngredientMassGrams } from "@etisk-mat/scoring";
import { describe, expect, it } from "vitest";
import { handleAdapt } from "./adaptations";
import { loadAdaptations, loadAvailability, loadCandidate, listCandidates } from "./fileStores";
import { listOwnRecipeIds, readOwnRecipeText } from "./ownRecipes";

/*
 * Oppskriftene i køen følger samme regler som nye (#674): et antall porsjoner kilden ikke oppgir er
 * merket som anslag, og ingen vekt per stykk er anslått av modellen.
 */
const PIPELINE_DIR = fileURLToPath(new URL("../../../../data/pipeline", import.meta.url));

/**
 * Mengder kilden ikke oppgir, men som bygger på en avgjørelse: en andel av en annen linje (mozzarella), og
 * mengder repo-eier har satt selv (tzatziki). Svar som ligger i `own-recipes/`, er en del av kilden. Standardporsjoner kjennes igjen av koden.
 */
const DECIDED_QUANTITIES = [
  "recipe-caprese-salat: ing-fersk-mozzarella",
  "recipe-tzatziki: ing-mvt-salt",
  "recipe-tzatziki: ing-mvt-pepper",
];

/** Matvaretabellens «porsjon» for rå kyllingfilet (03.205). Raden ligger i databasen og ikke i korpuset. */
const CHICKEN_FILLET_PORTIONS = new Map([
  ["ing-kyllingfilet", { grams: 195, foodName: "Kylling, filet, uten skinn, rå" }],
]);

const readJson = (file: string): unknown => JSON.parse(readFileSync(file, "utf8"));

/** Ingrediensene oppskriftene bruker: Matvaretabellen, og de pipelinen selv har opprettet. */
const ingredientsById = new Map<string, Ingredient>([
  ...matvaretabellenImport.ingredients.map((item) => [item.id, item] as const),
  ...readdirSync(path.join(PIPELINE_DIR, "ingredients"))
    .filter((file) => file.endsWith(".json"))
    .map((file) => {
      const item = readJson(path.join(PIPELINE_DIR, "ingredients", file));
      const parsed = Ingredient.parse(item);
      return [parsed.id, parsed] as const;
    }),
]);

/** Det en gjennomgått tilpasning sier (ADR 20270102-vftf), gjelder ved siden av kilden. */
const adaptations = await loadAdaptations(PIPELINE_DIR);

const committed = readdirSync(path.join(PIPELINE_DIR, "recipes"))
  .filter((file) => file.endsWith(".json"))
  .map(
    (file) =>
      readJson(path.join(PIPELINE_DIR, "recipes", file)) as {
        recipe: unknown;
        candidateId: string;
      },
  )
  // Leses oppskriften på nytt fra kilden, hører arbeidsfilene til en ny versjon og ikke til denne.
  .filter(({ candidateId }) => {
    const file = path.join(PIPELINE_DIR, "candidates", `${candidateId}.json`);
    return !existsSync(file) || !isBeforeRecipeImport(RecipeCandidate.parse(readJson(file)).status);
  })
  .map((entry) => {
    const workPath = (file: string) => path.join(PIPELINE_DIR, "work", entry.candidateId, file);
    const extractPath = workPath("extract.json");
    const sourcePath = workPath("source.txt");
    const workRecipePath = workPath("recipe.json");
    const stepsPath = path.join(PIPELINE_DIR, "steps", `${entry.candidateId}.json`);
    const issuesPath = path.join(PIPELINE_DIR, "issues", `${entry.candidateId}.json`);
    const url = Recipe.parse(entry.recipe).source.url;
    const adaptation = url && adaptations.get(normalizeSourceUrlKey(url));
    return {
      candidateId: entry.candidateId,
      recipe: Recipe.parse(entry.recipe),
      issues: existsSync(issuesPath)
        ? (readJson(issuesPath) as { issues: unknown[] }).issues.map((issue) =>
            ReviewIssue.parse(issue),
          )
        : [],
      source: [
        existsSync(sourcePath) ? readFileSync(sourcePath, "utf8") : "",
        ...(adaptation ? [adaptationText(adaptation)] : []),
      ].join("\n"),
      workCopy: existsSync(workRecipePath) ? Recipe.parse(readJson(workRecipePath)) : undefined,
      generatedSteps: existsSync(stepsPath)
        ? (readJson(stepsPath) as { result: { steps: RecipeStep[] } }).result.steps
        : [],
      extract: existsSync(extractPath) ? ExtractedRecipe.parse(readJson(extractPath)) : undefined,
    };
  });

describe("ingrediensene i filene", () => {
  // Slugen er unik i databasen, og to rader med samme navn kobles tilfeldig i neste kjøring (PR 909).
  it("har ingen utkast med samme navn som en ingrediens i Matvaretabellen-korpuset", () => {
    const corpusIds = new Set(matvaretabellenImport.ingredients.map(({ id }) => id));
    const drafts = [...ingredientsById.values()].filter(({ id }) => !corpusIds.has(id));
    const duplicates = matvaretabellenImport.ingredients.flatMap(({ id, slug }) => {
      const draft = findPipelineIngredient(slug, drafts);
      return draft ? [`${id} = ${draft.id}`] : [];
    });
    expect(duplicates).toEqual([]);
  });
});

describe("tilpasningene i filene (ADR 20270102-vftf)", () => {
  it("passer med kilden og med ingrediensene vi har", async () => {
    expect(await handleAdapt(PIPELINE_DIR, { dryRun: true })).toMatchObject({ ok: true });
  });
});

describe("tilgjengeligheten til varene (ADR 20270102-vftf)", () => {
  it("er vurdert for alle varene de ferdige oppskriftene trenger", async () => {
    const register = (await loadAvailability(PIPELINE_DIR)) ?? { entries: [] };
    const candidates = new Map((await listCandidates(PIPELINE_DIR)).map((item) => [item.id, item]));
    // En ny oppskrift som venter på en vurdering, holdes tilbake og skal ikke stoppe resten av kjøringen.
    const finished = committed.filter(({ candidateId }) =>
      ["needs_review", "published"].includes(candidates.get(candidateId)?.status ?? ""),
    );
    expect(finished.length).toBeGreaterThan(0);
    const missing = finished.flatMap(({ recipe }) =>
      recipe.ingredients
        .filter(({ optional, subRecipeId }) => !optional && subRecipeId === undefined)
        .filter((line) => !availabilityOfLine(line, register))
        .map(({ ingredientId, condition = "" }) => `${ingredientId} ${condition}`.trim()),
    );
    expect([...new Set(missing)]).toEqual([]);
  });
});

describe("oppskriftene i køen (#674)", () => {
  /** Det kilden oppgir: slik det er vurdert (ADR 20270101-h4x4), ellers slik koden leser uthentingen. */
  const statedIn = ({ recipe, extract }: (typeof committed)[number]) => {
    const { source, review } = recipe.portions ?? {};
    if (review) return { servings: source?.servings, range: source?.range };
    return extract ? sourceServings(extract) : undefined;
  };

  it("er merket når kilden ikke oppgir antall porsjoner, og bare da", () => {
    const wrong = committed.filter((entry) => {
      const stated = statedIn(entry);
      if (stated === undefined) return false;
      const isStated = stated?.servings !== undefined || stated?.range !== undefined;
      return isStated === (entry.recipe.servingsNotInSource === true);
    });
    expect(wrong.map(({ recipe }) => recipe.id)).toEqual([]);
  });

  it("har det kilden sier om porsjonene, også i arbeidskopien neste kjøring starter fra", () => {
    const missing = committed.filter(({ recipe, workCopy }) =>
      [recipe, workCopy].some((copy) => copy !== undefined && copy.portions === undefined),
    );
    expect(missing.map(({ recipe }) => recipe.id)).toEqual([]);
  });

  it("har kildens intervall av porsjoner når antallet ligger i det", () => {
    const ranged = committed.filter(({ recipe }) => recipe.servingsRange);
    expect(ranged.map(({ recipe }) => recipe.id)).toEqual(
      expect.arrayContaining(["recipe-caprese-salat", "recipe-gronnsaksuppe"]),
    );
    for (const entry of ranged) expect(entry.recipe.servingsRange).toEqual(statedIn(entry)?.range);
  });

  it("beholder de vurderte porsjonene når samme kilde leses på nytt", () => {
    for (const { recipe, extract } of committed) {
      if (!extract || !recipe.portions?.review) continue;
      const standardized = { ...recipe, servings: sourceServings(extract)?.servings ?? 1 };
      const { servings, portions, servingsRange } = withServingsOrigin(standardized, extract);
      const { id, ...before } = recipe;
      expect({ id, servings, portions, servingsRange }).toEqual({
        id,
        servings: before.servings,
        portions: before.portions,
        servingsRange: before.servingsRange,
      });
    }
  });

  // En oppskrift som ble publisert før regelen kom, skal også ha saken, så agentene ser den og kan løse den.
  it("har en åpen sak for hvert porsjonsanslag og hver linje som ikke er avgjort", () => {
    const withoutCase = committed
      .filter(({ recipe }) => recipe.status === "published")
      .flatMap(({ candidateId, recipe, issues }) => {
        const open = new Set(issues.filter(({ status }) => status === "open").map(({ id }) => id));
        const detectedAt = recipe.updatedAt;
        return [
          ...detectMissingServingsReviewIssues(candidateId, recipe, detectedAt),
          ...detectRecipeShapeReviewIssues(candidateId, recipe.ingredients, detectedAt),
          ...detectUncertainEdibleWeightReviewIssues(
            candidateId,
            recipe,
            ingredientsById,
            detectedAt,
          ),
          ...detectUncertainCoatingReviewIssues(candidateId, recipe, ingredientsById, detectedAt),
        ]
          .filter(({ id }) => !open.has(id))
          .map(({ kind, linePosition }) => `${recipe.id}: ${kind} ${linePosition ?? ""}`.trim());
      });
    expect(withoutCase).toEqual([]);
  });

  it("har bare spiselige andeler som står i Matvaretabellen (#868)", () => {
    const wrong = committed.flatMap(({ recipe }) =>
      recipe.ingredients.flatMap(({ ingredientId, edibleWeight }) => {
        if (edibleWeight === undefined) return [];
        const { foodId, fraction, productEan } = edibleWeight;
        // Andelen fra en butikkvare (#910) står ikke i en fil, men må være under 1.
        if (productEan !== undefined) return fraction < 1 ? [] : [`${recipe.id}: ${ingredientId}`];
        const expected = foodId === undefined ? 1 : ediblePartFor(foodId)?.fraction;
        return expected === fraction ? [] : [`${recipe.id}: ${ingredientId}`];
      }),
    );
    expect(wrong).toEqual([]);
  });

  it("har ingen publisert rett der vekten på boksen er regnet med væsken (#1078)", () => {
    const nameOf = (id: string) => ingredientsById.get(id)?.canonicalName;
    const undecided = committed
      .filter(({ recipe }) => recipe.status === "published")
      .flatMap(({ recipe, extract }) =>
        withLiquidFromSteps(recipe, extract?.steps ?? [], nameOf)
          .ingredients.filter((line) => lineWeightIncludesLiquid(line) && !line.edibleWeight)
          .map((line) => `${recipe.id}: ${line.ingredientId}`),
      );
    expect(undecided).toEqual([]);
  });

  it("har ingen publisert rett der vekten kilden oppgir som et intervall, ikke er brukt (#1124)", () => {
    const wrong = committed
      .filter(({ recipe }) => recipe.status === "published")
      .flatMap(({ recipe }) =>
        withWeightsFromSourceRange(recipe.ingredients)
          .filter((line, position) => line !== recipe.ingredients[position])
          .map((line) => `${recipe.id}: ${line.ingredientId}`),
      );
    expect(wrong).toEqual([]);
  });

  it("har ingen publisert rett der kokevann som helles av, er regnet med (#1121)", () => {
    const nameOf = (id: string) => ingredientsById.get(id)?.canonicalName;
    const wrong = committed
      .filter(({ recipe }) => recipe.status === "published")
      .flatMap(({ recipe, extract }) =>
        withCookingWaterFromSteps(recipe, extract?.steps ?? [], nameOf).ingredients.flatMap(
          ({ cookingWater }, position) =>
            cookingWater?.use === recipe.ingredients[position]!.cookingWater?.use
              ? []
              : [`${recipe.id}: ${cookingWater?.use ?? "blir igjen"}`],
        ),
      );
    expect(wrong).toEqual([]);
  });

  it("har bare hele avgjørelser om panering, og aldri en lagret andel (#869)", () => {
    const wrong = committed.filter(({ recipe }) => {
      const roles = recipe.ingredients.flatMap(({ coating }, position) =>
        coating ? [{ position, ...coating }] : [],
      );
      return (
        roles.some(({ fraction }) => fraction !== undefined) ||
        (roles.length > 0 && coatingProblem(roles) !== null)
      );
    });
    expect(wrong.map(({ recipe }) => recipe.id)).toEqual([]);
  });

  it("viser linjer som valgfrie når kilden sier det (#769)", () => {
    const wrong = committed.flatMap(({ recipe }) =>
      recipe.ingredients
        .filter((line) => withSourceOptional(line) !== line)
        .map((line) => `${recipe.id}: ${line.ingredientId}`),
    );
    expect(wrong).toEqual([]);
  });

  it("har ingen vekt per stykk som modellen har anslått", () => {
    const estimated = committed.flatMap(({ recipe }) =>
      recipe.ingredients
        // Vekten av en vanlig norsk pakke er hentet fra butikkvaren, og av en hel kyllingfilet fra
        // Matvaretabellen. Notatet sier det (ADR 0184 pkt. 12 og 19).
        .filter(
          (line) =>
            withoutEstimatedPieceMass(line) !== line &&
            !hasPackageWeightNote(line) &&
            !hasChickenFilletWeight(line, CHICKEN_FILLET_PORTIONS.get(line.ingredientId)),
        )
        .map((line) => `${recipe.id}: ${line.ingredientId}`),
    );
    expect(estimated).toEqual([]);
  });

  // Fasit fra Matvaretabellens porsjoner: én skive loff veier 40 g, ett fedd hvitløk 3 g.
  it.each([
    ["recipe-arme-riddere", "ing-mvt-loff", 120],
    ["recipe-pasta-med-spinat-og-pekannotter", "ing-mvt-hvitlok", 6],
  ])("%s: %s veier %i g ut fra kildebelagt delvekt", (recipeId, ingredientId, grams) => {
    const line = committed
      .find(({ recipe }) => recipe.id === recipeId)
      ?.recipe.ingredients.find((item) => item.ingredientId === ingredientId);
    const ingredient = matvaretabellenImport.ingredients.find((item) => item.id === ingredientId);
    expect(resolveIngredientMassGrams(line!, ingredient!)).toMatchObject({ ok: true, grams });
  });
});

describe("tall i alle importerte oppskrifter (#689)", () => {
  const imported = committed.flatMap(({ candidateId, recipe, extract, source, issues }) =>
    extract === undefined ? [] : [{ candidateId, recipe, extract, source, issues }],
  );

  it("har samlet tid bare når kilden oppgir den", () => {
    const wrong = imported.flatMap(({ recipe, extract, source }) => {
      const reason = unsupportedTotalTimeReason(extract, source);
      const same = extract.totalTimeMinutes === recipe.totalTimeMinutes;
      return reason === null && same ? [] : [`${recipe.id}: ${reason ?? "ulik uthentingen"}`];
    });
    expect(wrong).toEqual([]);
  });

  it("har bare tall i uthentingen som står i råkilden", () => {
    const wrong = imported.flatMap(({ extract, source }) =>
      textsWithNumbersNotInSource([...extract.ingredientLines, ...extract.steps], source),
    );
    expect(wrong).toEqual([]);
  });

  it("har bare tider, nedtellinger og grader kilden oppgir", () => {
    const wrong = imported.flatMap(({ recipe, extract, source }) => {
      const written = [...recipe.steps, ...recipe.preparationSteps, ...recipe.cookingSteps];
      return [
        ...timesAndTemperaturesNotIn(
          written,
          [...extract.steps, ...extract.ingredientLines, source],
          [extract.steps, [source]],
        ),
        ...inventedStepNumbers(
          recipe.structuredSteps ?? [],
          written,
          recipe.preparationSteps.length + recipe.cookingSteps.length > 0
            ? [...recipe.preparationSteps, ...recipe.cookingSteps]
            : recipe.steps,
        ),
      ].map((problem) => `${recipe.id}: ${problem}`);
    });
    expect(wrong).toEqual([]);
  });

  it("oppgir alle temperaturer i celsius", () => {
    const wrong = committed.flatMap(({ recipe }) =>
      temperaturesNotInCelsius([
        ...recipe.steps,
        ...recipe.preparationSteps,
        ...recipe.cookingSteps,
      ]).map((text) => `${recipe.id}: ${text}`),
    );
    expect(wrong).toEqual([]);
  });

  it("viser en mengde per person som et anslag (#770)", () => {
    const wrong = committed.flatMap(({ recipe }) =>
      recipe.ingredients
        .filter((line) => line.gramPerServing !== undefined && !hasEstimatedQuantityNote(line))
        .map((line) => `${recipe.id}: ${line.ingredientId}`),
    );
    expect(wrong).toEqual([]);
  });

  it("har bare mengder kilden oppgir, utenom dem som er avgjort", async () => {
    const answered = new Map<string, string[]>();
    for (const id of await listOwnRecipeIds(PIPELINE_DIR)) {
      const own = await readOwnRecipeText(PIPELINE_DIR, await loadCandidate(PIPELINE_DIR, id));
      if (own && "text" in own) answered.set(id, own.text.split("\n"));
    }
    /** Linjen slik eieren har skrevet den, når et svar har gitt den en mengde. */
    const ownerLines = (candidateId: string, sourceLines: readonly string[] = []) =>
      (answered.get(candidateId) ?? []).filter((text) =>
        sourceLines.some((line) => text.includes(line)),
      );
    const wrong = imported.flatMap(({ candidateId, recipe, extract, issues }) =>
      [...quantitiesNotInSource(recipe.ingredients, extract.steps).keys()]
        .map((position) => recipe.ingredients[position]!)
        // Anslått stekefett er regnet ut av koden etter en regel, og notatet sier det (ADR 0184 pkt. 13).
        .filter((line) => !hasEstimatedQuantityNote(line))
        // Bare en godkjent løsning gir en standardporsjon, og skjemaet krever at mengden er porsjonen × antallet.
        .filter((line) => line.gramPerServing === undefined)
        // «2 cups» og «half and half» gir halvparten, når avviket fra kilden er registrert og løst (#881).
        .filter((line) => !isResolvedSourceShare(line, issues))
        .filter(
          (line) =>
            quantitiesNotInSource(
              [{ ...line, sourceLines: ownerLines(candidateId, line.sourceLines) }],
              [],
            ).size > 0,
        )
        .map((line) => `${recipe.id}: ${line.ingredientId}`),
    );
    expect(wrong.sort()).toEqual([...DECIDED_QUANTITIES].sort());
  });
});

/*
 * Mengden står flere steder: i oppskriften, i arbeidskopien neste kjøring bygger på, og i trinnene leseren
 * følger. Rettes den ett sted, skal den rettes alle steder (#695). Et steg kan bruke en del av mengden når delene til
 * sammen blir hele (#1108).
 */
describe("mengdene er like overalt (#695)", () => {
  it("trinnene har samme mengde som ingredienslinjen", () => {
    const wrong = committed.flatMap(({ recipe, generatedSteps }) =>
      [generatedSteps, recipe.structuredSteps ?? []].flatMap((steps) =>
        stepQuantityProblems(recipe.ingredients, steps).map((problem) => `${recipe.id} ${problem}`),
      ),
    );
    expect(wrong).toEqual([]);
  });

  // Hele linjen, også ingrediens-id og kildelinjer: en ny kjøring bygger på arbeidskopien (#798).
  it("arbeidskopien har samme ingredienslinjer som oppskriften", () => {
    for (const { recipe, workCopy } of committed) {
      if (workCopy) expect(workCopy.ingredients, recipe.id).toEqual(recipe.ingredients);
    }
  });
});
