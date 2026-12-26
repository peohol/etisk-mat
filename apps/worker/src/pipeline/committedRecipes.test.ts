import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ExtractedRecipe,
  inventedStepNumbers,
  quantitiesNotInSource,
  Recipe,
  textsWithNumbersNotInSource,
  timesAndTemperaturesNotIn,
  unsupportedTotalTimeReason,
  withoutEstimatedPieceMass,
} from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { resolveIngredientMassGrams } from "@etisk-mat/scoring";
import { describe, expect, it } from "vitest";

/*
 * Oppskriftene i køen følger samme regler som nye (#674): et antall porsjoner kilden ikke oppgir er
 * merket som anslag, og ingen vekt per stykk er anslått av modellen.
 */
const PIPELINE_DIR = fileURLToPath(new URL("../../../../data/pipeline", import.meta.url));

/**
 * Oppskriftene som alt lå på nettstedet da regelen kom. Merkes de, forsvinner de fra katalogen, så de
 * venter på avgjørelsen om hvordan et anslag skal vises. Nye oppskrifter skal ikke inn her.
 */
const LIVE_BEFORE_RULE = new Set(["recipe-gresk-salat", "recipe-speilegg", "recipe-tzatziki"]);

/**
 * Mengder kilden ikke oppgir, men som bygger på en avgjørelse: standardporsjon (pitabrød, loff), en andel
 * av en annen linje (mozzarella) og mengder repo-eier har satt selv (tzatziki).
 */
const DECIDED_QUANTITIES = [
  "recipe-caprese-salat: ing-mozzarella",
  "recipe-falafel: ing-mvt-pitabrod",
  "recipe-gazpacho: ing-mvt-loff",
  "recipe-tzatziki: ing-mvt-salt",
  "recipe-tzatziki: ing-mvt-pepper",
];

/**
 * Eldre linjer der modellen anslo mengden før kontrollen kom. De rettes i #695 og fjernes herfra etter
 * hvert; testen feiler når en rettet linje blir stående. Nye oppskrifter skal ikke inn her.
 */
const WAITING_FOR_CORRECTION = [
  "recipe-bruschetta: ing-mvt-loff",
  "recipe-bruschetta: ing-mvt-hvitlok",
  "recipe-coleslaw: ing-mvt-hodekal",
  "recipe-coleslaw: ing-mvt-lok",
  "recipe-gazpacho: ing-mvt-agurk",
  "recipe-gazpacho: ing-mvt-agurk",
  "recipe-gazpacho: ing-mvt-lok",
  "recipe-gazpacho: ing-mvt-paprika-gronn",
  "recipe-gronnsaksuppe: ing-mvt-smor",
  "recipe-krydret-tomatsuppe: ing-mvt-hermetiske-tomater",
  "recipe-krydret-tomatsuppe: ing-mvt-kremflote",
  "recipe-lasagne-etisk-mat: ing-mvt-miso",
  "recipe-osteomelett: ing-mvt-salt",
  "recipe-osteomelett: ing-mvt-gulost",
  "recipe-osteomelett: ing-mvt-smor",
  "recipe-pico-de-gallo: ing-mvt-tomat",
  "recipe-pico-de-gallo: ing-mvt-lok",
  "recipe-potetmos: ing-mvt-potet",
  "recipe-potetmos: ing-mvt-smor",
  "recipe-potetmos: ing-mvt-melk",
  "recipe-salsa: ing-mvt-lok",
  "recipe-tabbouleh: ing-mvt-bulgurgryn",
  "recipe-tabbouleh: ing-mvt-persille",
  "recipe-tabbouleh: ing-mvt-paprika",
  "recipe-tabbouleh: ing-mvt-paprika",
];

const readJson = (file: string): unknown => JSON.parse(readFileSync(file, "utf8"));

const committed = readdirSync(path.join(PIPELINE_DIR, "recipes"))
  .filter((file) => file.endsWith(".json"))
  .map((file) => {
    const entry = readJson(path.join(PIPELINE_DIR, "recipes", file)) as {
      recipe: unknown;
      candidateId: string;
    };
    const workPath = (file: string) => path.join(PIPELINE_DIR, "work", entry.candidateId, file);
    const extractPath = workPath("extract.json");
    const sourcePath = workPath("source.txt");
    return {
      recipe: Recipe.parse(entry.recipe),
      source: existsSync(sourcePath) ? readFileSync(sourcePath, "utf8") : "",
      extract: existsSync(extractPath) ? ExtractedRecipe.parse(readJson(extractPath)) : undefined,
    };
  });

const queued = committed.filter(({ recipe }) => !LIVE_BEFORE_RULE.has(recipe.id));

describe("oppskriftene i køen (#674)", () => {
  it("er merket når kilden ikke oppgir antall porsjoner, og bare da", () => {
    const wrong = queued.filter(
      ({ recipe, extract }) =>
        extract !== undefined &&
        (extract.servings === undefined) !== (recipe.servingsNotInSource === true),
    );
    expect(wrong.map(({ recipe }) => recipe.id)).toEqual([]);
  });

  it("har ingen vekt per stykk som modellen har anslått", () => {
    const estimated = queued.flatMap(({ recipe }) =>
      recipe.ingredients
        .filter((line) => withoutEstimatedPieceMass(line) !== line)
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
  const imported = committed.flatMap(({ recipe, extract, source }) =>
    extract === undefined ? [] : [{ recipe, extract, source }],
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

  it("har bare tider, nedtellinger og grader kildens trinn oppgir", () => {
    const wrong = imported.flatMap(({ recipe, extract }) => {
      const written = [...recipe.steps, ...recipe.preparationSteps, ...recipe.cookingSteps];
      return [
        ...timesAndTemperaturesNotIn(written, [...extract.steps, ...extract.ingredientLines]),
        ...inventedStepNumbers(recipe.structuredSteps ?? [], written),
      ].map((problem) => `${recipe.id}: ${problem}`);
    });
    expect(wrong).toEqual([]);
  });

  it("har bare mengder kilden oppgir, utenom dem som er avgjort eller venter på retting", () => {
    const wrong = imported.flatMap(({ recipe, extract }) =>
      [...quantitiesNotInSource(recipe.ingredients, extract.steps).keys()].map(
        (position) => `${recipe.id}: ${recipe.ingredients[position]!.ingredientId}`,
      ),
    );
    expect(wrong.sort()).toEqual([...DECIDED_QUANTITIES, ...WAITING_FOR_CORRECTION].sort());
  });
});
