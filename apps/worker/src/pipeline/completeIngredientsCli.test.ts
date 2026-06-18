import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { Ingredient, Recipe, RecipeCandidate } from "@etisk-mat/domain";
import type { MatchableFood } from "@etisk-mat/matvaretabellen";
import {
  CompletionTemplate,
  buildCompletionTemplate,
  handleCompleteIngredients,
} from "./completeIngredientsCli";
import { deriveCompletionQueue } from "./ingredientCompletionQueue";
import { createFilePipelineStores, ensurePipelineDirs } from "./fileStores";

/**
 * Admin-review-kø for ufullstendige ingredienser (ADR 0099, slice 3b): utledning av køen, listing og
 * mal-skriving. Injisert Matvaretabellen-katalog (ingen live API).
 */

const TS = "2026-06-18T00:00:00.000Z";

const FOODS: MatchableFood[] = [
  { foodId: "99.1", foodName: "Testvare, rå" },
  { foodId: "06.999", foodName: "Lime, rå" },
];

/** Tomt ingrediens-utkast uten næringsbevis (en «tom ingrediensside»). */
function emptyDraft(id: string, name: string): Ingredient {
  return Ingredient.parse({
    id,
    canonicalName: name,
    slug: id.replace(/^ing-/, ""),
    category: "annet",
    evidenceIds: [],
    status: "draft",
    createdAt: TS,
    updatedAt: TS,
  });
}

/** Tilbakeholdt oppskrift som refererer en ufullstendig ingrediens (med løst masse). */
function blockedRecipe(): Recipe {
  return Recipe.parse({
    id: "recipe-test",
    title: "Testrett",
    slug: "testrett",
    servings: 2,
    ingredients: [{ ingredientId: "ing-testvare", displayQuantity: 100, displayUnit: "g", canonicalQuantity: 100, canonicalUnit: "g" }],
    steps: ["Bland."],
    source: { id: "srcm-x", sourceType: "database", title: "Testkilde", retrievedAt: TS },
    createdAt: TS,
    updatedAt: TS,
  });
}

describe("deriveCompletionQueue (ADR 0099 §1–2)", () => {
  let baseDir: string;

  beforeEach(async () => {
    baseDir = await mkdtemp(path.join(tmpdir(), "complete-ing-"));
    await ensurePipelineDirs(baseDir);
  });

  async function seedBlocked(): Promise<void> {
    const stores = createFilePipelineStores(baseDir, { now: () => new Date(TS) });
    await stores.ingredients.saveDraft(emptyDraft("ing-testvare", "Testvare"));
    await stores.candidates.save(
      RecipeCandidate.parse({
        id: "cand-test",
        status: "blocked_on_ingredients",
        sourceRecordId: "src-test",
        sourceUrl: "https://www.example.com/t",
        fingerprint: "url:example.com/t",
        recipeId: "recipe-test",
        provenanceRunIds: ["a", "b", "c", "d"],
        discoveredAt: TS,
        statusChangedAt: TS,
      }),
    );
    await mkdir(path.join(baseDir, "work", "cand-test"), { recursive: true });
    await writeFile(
      path.join(baseDir, "work", "cand-test", "recipe.json"),
      JSON.stringify(blockedRecipe(), null, 2),
      "utf8",
    );
  }

  it("utleder en task med eksakte manglende felt og blokkerte oppskrifter", async () => {
    await seedBlocked();
    const stores = createFilePipelineStores(baseDir, { now: () => new Date(TS) });
    const tasks = await deriveCompletionQueue(baseDir, { stores, foods: FOODS });
    expect(tasks).toHaveLength(1);
    const task = tasks[0]!;
    expect(task.ingredientId).toBe("ing-testvare");
    expect(task.blockedRecipeIds).toEqual(["recipe-test"]);
    // De ni næringsfeltene + fem miljøfelt + pris + tetthet = 16, alle «mangler».
    expect(task.fields).toHaveLength(16);
    expect(task.fields.every((f) => f.status === "mangler")).toBe(true);
    expect(task.fields.some((f) => f.key === "kcal" && f.dimension === "ernæring")).toBe(true);
    // Matvaretabellen-kandidat hentes fra bestAutoMatch().candidates.
    expect(task.candidates.some((c) => c.foodId === "99.1")).toBe(true);
  });

  it("tar med tomme utkast selv uten en blokkerende oppskrift", async () => {
    const stores = createFilePipelineStores(baseDir, { now: () => new Date(TS) });
    await stores.ingredients.saveDraft(emptyDraft("ing-limesaft", "Limesaft"));
    const tasks = await deriveCompletionQueue(baseDir, { stores, foods: FOODS });
    expect(tasks.map((t) => t.ingredientId)).toContain("ing-limesaft");
    expect(tasks[0]?.blockedRecipeIds).toEqual([]);
  });

  it("utelater vann (ernæringsmessig inert)", async () => {
    const stores = createFilePipelineStores(baseDir, { now: () => new Date(TS) });
    await stores.ingredients.saveDraft(emptyDraft("ing-vann", "Vann"));
    const tasks = await deriveCompletionQueue(baseDir, { stores, foods: FOODS });
    expect(tasks).toHaveLength(0);
  });

  it("utelater miljøfelt for et dokumentert hull (krydder)", async () => {
    const stores = createFilePipelineStores(baseDir, { now: () => new Date(TS) });
    // «Sort pepper» er et dokumentert P&N-hull (ADR 0074/0091): miljø er N/A, ikke et ekte hull.
    await stores.ingredients.saveDraft(emptyDraft("ing-sort-pepper", "Sort pepper"));
    const tasks = await deriveCompletionQueue(baseDir, { stores, foods: FOODS });
    const task = tasks.find((t) => t.ingredientId === "ing-sort-pepper")!;
    expect(task.fields.some((f) => f.dimension === "miljø")).toBe(false);
    // Ernæring, pris og tetthet er fortsatt med.
    expect(task.fields.some((f) => f.dimension === "ernæring")).toBe(true);
  });
});

describe("buildCompletionTemplate", () => {
  it("lager redigerbare rader for hvert manglende felt", () => {
    const template = buildCompletionTemplate({
      ingredientId: "ing-limesaft",
      name: "Limesaft",
      fields: [
        { key: "kcal", dimension: "ernæring", label: "Energi (kcal)", status: "mangler" },
        { key: "g_per_ml", dimension: "tetthet", label: "Tetthet (g/ml)", status: "fylt" },
      ],
      candidates: [{ foodId: "06.999", foodName: "Lime, rå", score: 80 }],
      unknownUnits: [],
      blockedRecipeIds: ["recipe-guac"],
    });
    expect(template.nutritionChoiceFoodId).toBeNull();
    // Bare «mangler»-felt blir redigerbare rader.
    expect(template.fieldEntries).toHaveLength(1);
    expect(template.fieldEntries[0]?.key).toBe("kcal");
    expect(template.fieldEntries[0]?.decision).toBeNull();
  });
});

describe("handleCompleteIngredients", () => {
  let baseDir: string;

  beforeEach(async () => {
    baseDir = await mkdtemp(path.join(tmpdir(), "complete-ing-cli-"));
    await ensurePipelineDirs(baseDir);
    const stores = createFilePipelineStores(baseDir, { now: () => new Date(TS) });
    await stores.ingredients.saveDraft(emptyDraft("ing-limesaft", "Limesaft"));
  });

  it("--list viser køen", async () => {
    const result = await handleCompleteIngredients(baseDir, { list: true, foods: FOODS });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("ing-limesaft");
    expect(result.message).toContain("ernæring");
  });

  it("--ingredient skriver en beslutnings-mal", async () => {
    const result = await handleCompleteIngredients(baseDir, { ingredientId: "ing-limesaft", foods: FOODS });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("Skrev beslutnings-mal");
    const template = CompletionTemplate.parse(
      JSON.parse(await readFile(path.join(baseDir, "ingredient-completions", "ing-limesaft.json"), "utf8")),
    );
    expect(template.ingredientId).toBe("ing-limesaft");
    expect(template.fieldEntries.some((e) => e.key === "kcal")).toBe(true);
  });

  it("--ingredient på en ukjent id feiler tydelig", async () => {
    const result = await handleCompleteIngredients(baseDir, { ingredientId: "ing-finnes-ikke", foods: FOODS });
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Fant ikke");
  });
});
