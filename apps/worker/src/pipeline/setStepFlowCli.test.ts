import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Recipe } from "@etisk-mat/domain";
import { handleSetStepFlow, listRecipesWithoutFlow } from "./setStepFlowCli";

const TS = "2026-06-01T00:00:00.000Z";
const recipe = Recipe.parse({
  id: "gryte",
  title: "Gryte",
  slug: "gryte",
  servings: 2,
  ingredients: [
    {
      ingredientId: "ing-linser",
      displayQuantity: 200,
      displayUnit: "g",
      canonicalQuantity: 200,
      canonicalUnit: "g",
    },
  ],
  steps: ["Kok linsene.", "Lag dressingen.", "Server."],
  structuredSteps: [
    { id: "finn", order: 0, kind: "gather_ingredients", text: "Finn frem ingrediensene." },
    { id: "kok", order: 1, kind: "cook", text: "Kok linsene." },
    { id: "dressing", order: 2, kind: "combine", text: "Lag dressingen." },
    { id: "server", order: 3, kind: "serve", text: "Server." },
  ],
  source: { id: "srcmeta-gryte", sourceType: "manual_entry", title: "Gryte", retrievedAt: TS },
  status: "published",
  createdAt: TS,
  updatedAt: TS,
});
const row = (text: string, after: number[], unattended = false, flexible = false) => ({
  text,
  after,
  activeMinutes: { low: 2, high: 5 },
  unattended,
  flexible,
});
const sheet = [
  row("Kok linsene.", [], true),
  row("Lag dressingen.", [], false, true),
  row("Server.", [1, 2]),
];

let baseDir: string;
const read = async (rel: string) => JSON.parse(await readFile(path.join(baseDir, rel), "utf8"));

beforeEach(async () => {
  baseDir = await mkdtemp(path.join(tmpdir(), "set-step-flow-"));
  const write = async (rel: string, value: unknown) => {
    await mkdir(path.dirname(path.join(baseDir, rel)), { recursive: true });
    await writeFile(path.join(baseDir, rel), JSON.stringify(value));
  };
  await write("recipes/gryte.json", {
    recipe,
    sourceIngredientLines: ["linser"],
    candidateId: "c",
  });
  await write("work/c/recipe.json", recipe);
});
afterEach(() => rm(baseDir, { recursive: true, force: true }));

describe("handleSetStepFlow", () => {
  it("setter rekkefølgen begge steder, og lar tekst og versjon stå", async () => {
    expect(await listRecipesWithoutFlow(baseDir)).toEqual(["gryte"]);
    const result = await handleSetStepFlow(baseDir, { gryte: sheet });
    expect(result.message).toContain("Gryte: 1 steg passer seg selv, 1 kan gjøres tidligere");
    for (const next of [
      (await read("recipes/gryte.json")).recipe,
      await read("work/c/recipe.json"),
    ]) {
      // En nyere versjon ville bedt redaktøren om å vise oppskriften på nytt, uten at leseren ser noe nytt.
      expect(next.updatedAt).toBe(TS);
      expect(next.structuredSteps.map(({ text }: { text: string }) => text)).toEqual(
        recipe.structuredSteps!.map(({ text }) => text),
      );
      expect(next.structuredSteps[3].dependsOn).toEqual(["kok", "dressing"]);
    }
    expect(await listRecipesWithoutFlow(baseDir)).toEqual([]);
  });

  it("skriver ingenting når teksten er en annen eller rekkefølgen ikke henger sammen", async () => {
    const before = await read("recipes/gryte.json");
    const [first, second] = sheet;
    for (const wrong of [
      [{ ...first!, text: "Kok risen." }, ...sheet.slice(1)],
      [first!, second!, row("Server.", [2])],
    ]) {
      const result = await handleSetStepFlow(baseDir, { gryte: wrong });
      expect(result.ok).toBe(false);
      expect(result.message).toContain("gryte: ");
      expect(await read("recipes/gryte.json")).toEqual(before);
    }
  });
});
