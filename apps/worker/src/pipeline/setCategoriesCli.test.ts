import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handleSetCategories } from "./setCategoriesCli";

const TS = "2026-12-26T00:00:00.000Z";
const CATEGORIES = { meals: ["lunsj"], servingRoles: ["forrett", "smarett"], dishTypes: ["suppe"] };

const recipe = (id: string) => ({
  id,
  title: id,
  slug: id,
  servings: 4,
  ingredients: [{ ingredientId: "ing-tomat", unspecifiedQuantity: true, note: "etter smak" }],
  steps: ["Kjør alt i en blender."],
  source: { id: `srcmeta-${id}`, sourceType: "manual_entry", title: id, retrievedAt: TS },
  tags: ["spansk"],
  status: "published",
  createdAt: TS,
  updatedAt: TS,
});

let baseDir: string;
const file = (rel: string) => path.join(baseDir, rel);
const FILES = ["suppe", "salat"].flatMap((id) => [
  `recipes/${id}.json`,
  `work/c-${id}/recipe.json`,
]);
const readAll = () => Promise.all(FILES.map((rel) => readFile(file(rel), "utf8")));

beforeEach(async () => {
  baseDir = await mkdtemp(path.join(tmpdir(), "set-categories-"));
  const write = async (rel: string, value: unknown) => {
    await mkdir(path.dirname(file(rel)), { recursive: true });
    await writeFile(file(rel), JSON.stringify(value));
  };
  for (const id of ["suppe", "salat"]) {
    await write(`recipes/${id}.json`, {
      recipe: recipe(id),
      sourceIngredientLines: ["tomat"],
      candidateId: `c-${id}`,
    });
    await write(`work/c-${id}/recipe.json`, recipe(id));
  }
});
afterEach(() => rm(baseDir, { recursive: true, force: true }));

describe("handleSetCategories (#825)", () => {
  it("setter kategoriene i oppskriften og arbeidskopien, og lar resten stå", async () => {
    const before = await readAll();
    const result = await handleSetCategories(baseDir, { suppe: CATEGORIES });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("Fortsatt uten serveringsrolle: salat");

    const [recipeFile, workFile, ...others] = await readAll();
    const expected = { categories: CATEGORIES, tags: ["spansk"], steps: recipe("suppe").steps };
    expect(JSON.parse(recipeFile!).recipe).toMatchObject(expected);
    expect(JSON.parse(workFile!)).toMatchObject(expected);
    expect(others).toEqual(before.slice(2));
  });

  it.each([
    ["ukjent id", { ...CATEGORIES, dishTypes: ["supe"] }, "salat"],
    ["gjentatt id", { ...CATEGORIES, meals: ["lunsj", "lunsj"] }, "salat"],
    ["manglende serveringsrolle", { meals: ["lunsj"] }, "salat"],
    ["ukjent oppskrift", CATEGORIES, "finnes-ikke"],
  ])("skriver ingenting når én oppskrift har %s", async (_name, invalid, id) => {
    const before = await readAll();
    const result = await handleSetCategories(baseDir, { suppe: CATEGORIES, [id]: invalid });
    expect(result.ok).toBe(false);
    expect(result.message).toContain(id);
    expect(await readAll()).toEqual(before);
  });

  it("skriver ingenting ved tørrkjøring", async () => {
    const before = await readAll();
    const result = await handleSetCategories(baseDir, { suppe: CATEGORIES }, { dryRun: true });
    expect(result.message).toContain("TØRRKJØRING");
    expect(await readAll()).toEqual(before);
  });
});
