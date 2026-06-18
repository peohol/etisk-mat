import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { Ingredient, Recipe, RecipeCandidate } from "@etisk-mat/domain";
import type { ApiFood, MatchableFood } from "@etisk-mat/matvaretabellen";
import {
  CompletionTemplate,
  buildCompletionTemplate,
  handleCompleteIngredients,
  templateToDecision,
} from "./completeIngredientsCli";
import { deriveCompletionQueue } from "./ingredientCompletionQueue";
import { createFilePipelineStores, ensurePipelineDirs, loadCandidate } from "./fileStores";
import { loadAppliedCompletion } from "./ingredientCompletionStore";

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

/** Minimal Matvaretabellen-matvare med alle mappede konstituenter + en dl-porsjon (tetthet). */
const APPLY_FOOD: ApiFood = {
  foodId: "99.1",
  foodGroupId: "06",
  foodName: "Testvare, rå",
  energy: { sourceId: "U.1", quantity: 200, unit: "kJ" },
  calories: { sourceId: "U.1", quantity: 48, unit: "kcal" },
  constituents: [
    { nutrientId: "Protein", sourceId: "U.1", quantity: 1, unit: "g" },
    { nutrientId: "Fett", sourceId: "U.1", quantity: 0.2, unit: "g" },
    { nutrientId: "Karbo", sourceId: "U.1", quantity: 10, unit: "g" },
    { nutrientId: "Fiber", sourceId: "U.1", quantity: 2, unit: "g" },
    { nutrientId: "Mono+Di", sourceId: "U.1", quantity: 8, unit: "g" },
    { nutrientId: "Mettet", sourceId: "U.1", quantity: 0.1, unit: "g" },
    { nutrientId: "NaCl", sourceId: "U.1", quantity: 0.01, unit: "g" },
  ],
  portions: [{ portionName: "1 dl", portionUnit: "dl", quantity: 100, unit: "g" }],
};

describe("handleCompleteIngredients --apply (ADR 0099 §3c)", () => {
  let baseDir: string;

  beforeEach(async () => {
    baseDir = await mkdtemp(path.join(tmpdir(), "complete-apply-"));
    await ensurePipelineDirs(baseDir);
  });

  /** Tilbakeholdt oppskrift med løst masse for ufullstendig-ingrediensen + valgfri annen ingrediens. */
  async function seedBlocked(lines: { ingredientId: string; g: number }[]): Promise<void> {
    const stores = createFilePipelineStores(baseDir, { now: () => new Date(TS) });
    await stores.ingredients.saveDraft(emptyDraft("ing-testvare", "Testvare"));
    const recipe = Recipe.parse({
      id: "recipe-test",
      title: "Testrett",
      slug: "testrett",
      servings: 2,
      ingredients: lines.map((l) => ({
        ingredientId: l.ingredientId,
        displayQuantity: l.g,
        displayUnit: "g",
        canonicalQuantity: l.g,
        canonicalUnit: "g",
      })),
      steps: ["Bland."],
      source: { id: "srcm-x", sourceType: "database", title: "Testkilde", retrievedAt: TS },
      createdAt: TS,
      updatedAt: TS,
    });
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
      JSON.stringify(recipe, null, 2),
      "utf8",
    );
  }

  async function writeTemplate(ingredientId: string, mutate: (t: CompletionTemplate) => void): Promise<void> {
    const stores = createFilePipelineStores(baseDir, { now: () => new Date(TS) });
    const tasks = await deriveCompletionQueue(baseDir, { stores, foods: [APPLY_FOOD] });
    const task = tasks.find((t) => t.ingredientId === ingredientId)!;
    const template = buildCompletionTemplate(task);
    mutate(template);
    await writeFile(
      path.join(baseDir, "ingredient-completions", `${ingredientId}.json`),
      JSON.stringify(template, null, 2),
      "utf8",
    );
  }

  it("Matvaretabellen-valg fyller ernæring (kilde-rent) og frigir oppskriften", async () => {
    await seedBlocked([{ ingredientId: "ing-testvare", g: 100 }]);
    await writeTemplate("ing-testvare", (t) => {
      t.nutritionChoiceFoodId = "99.1";
    });
    const result = await handleCompleteIngredients(baseDir, {
      ingredientId: "ing-testvare",
      apply: true,
      foods: [APPLY_FOOD],
      now: () => new Date(TS),
    });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("Frigitt");
    expect(result.message).toContain("cand-test");

    const applied = await loadAppliedCompletion(baseDir, "ing-testvare");
    expect(applied?.nutrition).toHaveLength(9);
    // Kilde-renhet: alle bevis peker på Matvaretabellen.
    expect(applied?.nutrition.every((e) => e.source.sourceRecordId === "src-matvaretabellen")).toBe(true);
    expect(applied?.densityGramPerMl).toBe(1);

    expect((await loadCandidate(baseDir, "cand-test")).status).toBe("canonicalized");
  });

  it("fritekst skriver en KI-prompt først, så realiserer et godkjent-kildebevis ved svar", async () => {
    await seedBlocked([{ ingredientId: "ing-mvt-gulrot", g: 100 }, { ingredientId: "ing-testvare", g: 50 }]);
    await writeTemplate("ing-testvare", (t) => {
      for (const entry of t.fieldEntries) {
        if (entry.key === "kcal") {
          entry.decision = "fritekst";
          entry.freeText = "48 kcal/100 g ifølge Matvaretabellen lignende vare";
        }
      }
    });

    // Første apply: ingen svar-fil → skriver prompt og venter (status uendret).
    const first = await handleCompleteIngredients(baseDir, {
      ingredientId: "ing-testvare",
      apply: true,
      now: () => new Date(TS),
    });
    expect(first.ok).toBe(true);
    expect(first.message).toContain("KI-standardisering kreves");
    expect((await loadCandidate(baseDir, "cand-test")).status).toBe("blocked_on_ingredients");

    // KI (modellen) svarer med ett kildebelagt bevis mot en GODKJENT kilde.
    await writeFile(
      path.join(baseDir, "ingredient-completions", "ing-testvare.response.json"),
      JSON.stringify({
        evidence: [
          {
            id: "ev-compl-fritekst-kcal",
            subjectType: "ingredient",
            subjectId: "ing-testvare",
            claim: "Energi 48 kcal per 100 g",
            dimension: "health",
            value: 48,
            valueUnit: "kcal",
            valueBasis: "per_100g",
            source: {
              id: "srcm-compl-fritekst",
              sourceRecordId: "src-matvaretabellen",
              sourceType: "database",
              title: "Matvaretabellen",
              retrievedAt: TS,
            },
            confidence: 0.7,
            retrievedAt: TS,
          },
        ],
      }),
      "utf8",
    );

    const second = await handleCompleteIngredients(baseDir, {
      ingredientId: "ing-testvare",
      apply: true,
      now: () => new Date(TS),
    });
    expect(second.ok).toBe(true);
    const applied = await loadAppliedCompletion(baseDir, "ing-testvare");
    expect(applied?.nutrition).toHaveLength(1);
    expect((await loadCandidate(baseDir, "cand-test")).status).toBe("canonicalized");
  });

  it("avviser et fritekst-bevis mot en IKKE-godkjent kilde (kilde-renhet)", async () => {
    await seedBlocked([{ ingredientId: "ing-mvt-gulrot", g: 100 }, { ingredientId: "ing-testvare", g: 50 }]);
    await writeTemplate("ing-testvare", (t) => {
      for (const entry of t.fieldEntries) {
        if (entry.key === "kcal") {
          entry.decision = "fritekst";
          entry.freeText = "noe uten kilde";
        }
      }
    });
    await handleCompleteIngredients(baseDir, { ingredientId: "ing-testvare", apply: true, now: () => new Date(TS) });
    await writeFile(
      path.join(baseDir, "ingredient-completions", "ing-testvare.response.json"),
      JSON.stringify({
        evidence: [
          {
            id: "ev-compl-bad",
            subjectType: "ingredient",
            subjectId: "ing-testvare",
            claim: "Energi 48 kcal per 100 g",
            dimension: "health",
            value: 48,
            valueUnit: "kcal",
            valueBasis: "per_100g",
            source: { id: "srcm-bad", sourceRecordId: "src-finnes-ikke", sourceType: "database", title: "Ukjent kilde", retrievedAt: TS },
            confidence: 0.7,
            retrievedAt: TS,
          },
        ],
      }),
      "utf8",
    );
    const result = await handleCompleteIngredients(baseDir, { ingredientId: "ing-testvare", apply: true, now: () => new Date(TS) });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("ikke godkjent");
    const applied = await loadAppliedCompletion(baseDir, "ing-testvare");
    expect(applied?.nutrition).toHaveLength(0);
    // Ikke frigitt – ingrediensen er fortsatt ufullstendig.
    expect((await loadCandidate(baseDir, "cand-test")).status).toBe("blocked_on_ingredients");
  });

  it("avviser et bevis i en ikke-støttet dimensjon (pris) – slipper ikke inn i nærings-bunten", async () => {
    await seedBlocked([{ ingredientId: "ing-mvt-gulrot", g: 100 }, { ingredientId: "ing-testvare", g: 50 }]);
    await writeTemplate("ing-testvare", (t) => {
      for (const entry of t.fieldEntries) {
        if (entry.key === "nok_per_kg") {
          entry.decision = "fritekst";
          entry.freeText = "40 kr/kg";
        }
      }
    });
    await handleCompleteIngredients(baseDir, { ingredientId: "ing-testvare", apply: true, now: () => new Date(TS) });
    await writeFile(
      path.join(baseDir, "ingredient-completions", "ing-testvare.response.json"),
      JSON.stringify({
        evidence: [
          {
            id: "ev-compl-pris",
            subjectType: "ingredient",
            subjectId: "ing-testvare",
            claim: "Pris 40 kr/kg",
            dimension: "price",
            value: 40,
            valueUnit: "nok",
            valueBasis: "per_kg",
            source: { id: "srcm-p", sourceRecordId: "src-kassalapp", sourceType: "database", title: "Kassalapp", retrievedAt: TS },
            confidence: 0.7,
            retrievedAt: TS,
          },
        ],
      }),
      "utf8",
    );
    const result = await handleCompleteIngredients(baseDir, { ingredientId: "ing-testvare", apply: true, now: () => new Date(TS) });
    expect(result.message).toContain("støttes ikke");
    const applied = await loadAppliedCompletion(baseDir, "ing-testvare");
    expect(applied?.nutrition).toHaveLength(0);
    expect((await loadCandidate(baseDir, "cand-test")).status).toBe("blocked_on_ingredients");
  });

  it("avviser et health-bevis fra en kilde som ikke er godkjent for nutrition (kun recipe)", async () => {
    await seedBlocked([{ ingredientId: "ing-mvt-gulrot", g: 100 }, { ingredientId: "ing-testvare", g: 50 }]);
    await writeTemplate("ing-testvare", (t) => {
      for (const entry of t.fieldEntries) {
        if (entry.key === "kcal") {
          entry.decision = "fritekst";
          entry.freeText = "noe";
        }
      }
    });
    await handleCompleteIngredients(baseDir, { ingredientId: "ing-testvare", apply: true, now: () => new Date(TS) });
    await writeFile(
      path.join(baseDir, "ingredient-completions", "ing-testvare.response.json"),
      JSON.stringify({
        evidence: [
          {
            id: "ev-compl-wb",
            subjectType: "ingredient",
            subjectId: "ing-testvare",
            claim: "Energi 48 kcal per 100 g",
            dimension: "health",
            value: 48,
            valueUnit: "kcal",
            valueBasis: "per_100g",
            // src-wikibooks-cookbook er full, men kun godkjent for «recipe» – ikke nutrition.
            source: { id: "srcm-wb", sourceRecordId: "src-wikibooks-cookbook", sourceType: "other", title: "Wikibooks Cookbook", retrievedAt: TS },
            confidence: 0.7,
            retrievedAt: TS,
          },
        ],
      }),
      "utf8",
    );
    const result = await handleCompleteIngredients(baseDir, { ingredientId: "ing-testvare", apply: true, now: () => new Date(TS) });
    expect(result.message).toContain("ikke godkjent (full) for nutrition");
    const applied = await loadAppliedCompletion(baseDir, "ing-testvare");
    expect(applied?.nutrition).toHaveLength(0);
    expect((await loadCandidate(baseDir, "cand-test")).status).toBe("blocked_on_ingredients");
  });

  it("merker IKKE hele ernæringen «umulig» når bare ett næringsfelt er merket (ikke frigitt)", async () => {
    await seedBlocked([{ ingredientId: "ing-mvt-gulrot", g: 100 }, { ingredientId: "ing-testvare", g: 50 }]);
    await writeTemplate("ing-testvare", (t) => {
      // Bare ETT næringsfelt merkes umulig; resten står uavklart.
      const first = t.fieldEntries.find((entry) => entry.key === "kcal");
      if (first) first.decision = "ikke_mulig";
    });
    const result = await handleCompleteIngredients(baseDir, { ingredientId: "ing-testvare", apply: true, now: () => new Date(TS) });
    const applied = await loadAppliedCompletion(baseDir, "ing-testvare");
    expect(applied?.nutritionImpossible).toBe(false);
    expect(result.message).not.toContain("Frigitt");
    expect((await loadCandidate(baseDir, "cand-test")).status).toBe("blocked_on_ingredients");
  });

  it("«ikke mulig» for ernæring frigir oppskriften (ærlig opplyst) når andre ingredienser bærer skåren", async () => {
    await seedBlocked([{ ingredientId: "ing-mvt-gulrot", g: 100 }, { ingredientId: "ing-testvare", g: 50 }]);
    await writeTemplate("ing-testvare", (t) => {
      for (const entry of t.fieldEntries) {
        if (entry.dimension === "ernæring") entry.decision = "ikke_mulig";
      }
    });
    const result = await handleCompleteIngredients(baseDir, {
      ingredientId: "ing-testvare",
      apply: true,
      now: () => new Date(TS),
    });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("ikke mulig");
    expect(result.message).toContain("Frigitt");
    const applied = await loadAppliedCompletion(baseDir, "ing-testvare");
    expect(applied?.nutritionImpossible).toBe(true);
    expect((await loadCandidate(baseDir, "cand-test")).status).toBe("canonicalized");
  });
});

describe("templateToDecision", () => {
  it("konverterer mala til en validert beslutning", () => {
    const decision = templateToDecision(
      {
        ingredientId: "ing-x",
        name: "X",
        task: {},
        nutritionChoiceFoodId: "06.1",
        nutritionChoiceRationale: null,
        fieldEntries: [
          { key: "kg_co2e", dimension: "miljø", label: "CO2e", status: "mangler", decision: "ikke_mulig", freeText: null, rationale: "ingen kilde" },
        ],
        unitEntries: [{ unit: "klype", canonicalUnit: "g", amount: 0.4, rationale: "standard klype" }],
      },
      () => "compl-1",
      () => new Date(TS),
    );
    expect(decision.nutritionChoice?.foodId).toBe("06.1");
    expect(decision.fieldDecisions[0]?.kind).toBe("ikke_mulig");
    expect(decision.unitDefinitions[0]?.amount).toBe(0.4);
  });
});
