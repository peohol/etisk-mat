import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createStubModelClient } from "@etisk-mat/agents";
import { normalizeTitleKey, RecipeCandidate } from "@etisk-mat/domain";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFilePipelineStores, listRejectedCandidates, loadCandidate } from "./fileStores";
import { runExtractStep, startCandidate } from "./steps";
import { handleWithdraw } from "./withdrawCli";

const COMMITTED = fileURLToPath(new URL("../../../../data/pipeline", import.meta.url));
const OMELETTE = "e1709bf7-3cb7-4f0c-942d-dc4c9f3e152e";
const SALAD = "recipe-gresk-salat";
const REASON = { reason: "Bygger på varer som ikke er å få i norske butikker." };

let baseDir: string;
const read = async (rel: string) => JSON.parse(await readFile(path.join(baseDir, rel), "utf8"));

beforeEach(async () => {
  baseDir = await mkdtemp(path.join(tmpdir(), "withdraw-"));
  for (const part of ["candidates", "recipes", "rejected", "live-catalog-allowlist.json"]) {
    await cp(path.join(COMMITTED, part), path.join(baseDir, part), { recursive: true });
  }
});
afterEach(() => rm(baseDir, { recursive: true, force: true }));

describe("handleWithdraw (ADR 20270102-vftf)", () => {
  it("tar oppskriften ut av katalogen, og beholder den med grunn og kildelinjer", async () => {
    const before = await read(`recipes/${SALAD}.json`);
    expect((await handleWithdraw(baseDir, { [SALAD]: REASON }, { dryRun: true })).ok).toBe(true);
    expect((await loadCandidate(baseDir, before.candidateId)).status).toBe("published");

    expect((await handleWithdraw(baseDir, { [SALAD]: REASON })).ok).toBe(true);
    expect((await loadCandidate(baseDir, before.candidateId)).status).toBe("rejected");
    expect((await read("live-catalog-allowlist.json")).recipeIds).not.toContain(SALAD);
    expect(await read(`recipes/${SALAD}.json`)).toEqual({
      ...before,
      recipe: { ...before.recipe, status: "draft" },
    });
    expect(
      (await listRejectedCandidates(baseDir)).find(
        ({ candidateId }) => candidateId === before.candidateId,
      ),
    ).toMatchObject({
      reason: "withdrawn",
      notes: REASON.reason,
      sourceIngredientLines: before.sourceIngredientLines,
    });
  });

  it("skriver ingenting når én av oppskriftene er ukjent, alt er tatt ut eller mangler grunn", async () => {
    for (const input of [
      { [SALAD]: REASON, "recipe-finnes-ikke": REASON },
      { [SALAD]: REASON, "recipe-osteomelett": REASON },
      { [SALAD]: { reason: "nei" } },
    ]) {
      expect((await handleWithdraw(baseDir, input)).ok).toBe(false);
      expect((await read("live-catalog-allowlist.json")).recipeIds).toContain(SALAD);
    }
  });
});

describe("en ny oppskrift som ikke kan brukes", () => {
  it("stoppes med kandidat-id-en, og kildelinjene hindrer at den hentes inn igjen", async () => {
    const stores = createFilePipelineStores(baseDir);
    const sourceUrl = "https://en.wikibooks.org/wiki/Cookbook:Rare_Stew";
    const started = await startCandidate(
      { sourceRecordId: "src-wikibooks-cookbook", sourceUrl, sourceTitle: "Rare Stew" },
      stores,
    );
    const lines = ["500 g kangaroo tail", "2 onions"];
    await mkdir(path.join(baseDir, "work", started.id), { recursive: true });
    await writeFile(
      path.join(baseDir, "work", started.id, "extract.response.json"),
      JSON.stringify({
        title: "Rare Stew",
        language: "en",
        ingredientLines: lines,
        steps: ["Stew the tail."],
        sourceUrl,
      }),
    );
    await stores.candidates.save(RecipeCandidate.parse({ ...started, status: "prefiltered" }));
    expect((await handleWithdraw(baseDir, { [started.id]: REASON })).ok).toBe(true);
    expect((await loadCandidate(baseDir, started.id)).status).toBe("rejected");
    expect(
      (await listRejectedCandidates(baseDir)).find(({ candidateId }) => candidateId === started.id),
    ).toMatchObject({ reason: "withdrawn", sourceIngredientLines: lines });
  });
});

describe("osteomeletten som er tatt ut (regresjon)", () => {
  const extract = async (sourceUrl: string, title: string, ingredientLines: string[]) => {
    const stores = createFilePipelineStores(baseDir);
    const started = await startCandidate(
      { sourceRecordId: "src-wikibooks-cookbook", sourceUrl, sourceTitle: title },
      stores,
    );
    const steps = ["Cook the eggs in the butter, add the cheese and fold."];
    const response = { title, language: "en", ingredientLines, steps, sourceUrl, servings: 1 };
    return runExtractStep(
      RecipeCandidate.parse({ ...started, status: "prefiltered" }),
      ["Serves 1", ...ingredientLines, ...steps].join("\n"),
      createStubModelClient(() => JSON.stringify({ ...response, servingsText: "Serves 1" })),
      stores,
    );
  };

  it("er ute av katalogen, men ligger der med kildelinjene og skårene", async () => {
    expect((await loadCandidate(COMMITTED, OMELETTE)).status).toBe("rejected");
    expect((await read("live-catalog-allowlist.json")).recipeIds).not.toContain(
      "recipe-osteomelett",
    );
    expect((await read("recipes/recipe-osteomelett.json")).sourceIngredientLines).toHaveLength(7);
    await expect(
      readFile(path.join(COMMITTED, "scores", `${OMELETTE}.json`)),
    ).resolves.toBeTruthy();
  });

  it("kommer ikke inn igjen fra en annen adresse med et annet navn", async () => {
    const { sourceIngredientLines } = await read("recipes/recipe-osteomelett.json");
    const result = await extract(
      "https://en.wikibooks.org/wiki/Cookbook:Three_Cheese_Omelet",
      "Three Cheese Omelet",
      [...sourceIngredientLines.slice(1), "2 large eggs, room temperature and beaten"],
    );
    expect(result.outcome).toBe("rejected");
    expect((await listRejectedCandidates(baseDir)).map(({ reason }) => reason)).toContain(
      "previously_rejected",
    );
  });

  it("hindrer ikke en vanlig osteomelett, heller ikke i duplikatkontrollen", async () => {
    const lines = ["3 eggs", "40 g grated mild cheese", "1 tablespoon of butter"];
    const result = await extract(
      "https://en.wikibooks.org/wiki/Cookbook:Plain_Cheese_Omelet",
      "Osteomelett med gulost",
      lines,
    );
    expect(result.outcome).toBe("advanced");
    const comparable = await createFilePipelineStores(baseDir).corpus.findComparableRecipes(
      normalizeTitleKey("Osteomelett med gulost"),
      lines,
    );
    expect(comparable.map(({ recipeId }) => recipeId)).not.toContain("recipe-osteomelett");
    expect(comparable.map(({ recipeId }) => recipeId)).toContain(SALAD);
  });
});
