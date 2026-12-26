import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { Recipe, lostSourceQuantities } from "@etisk-mat/domain";
import { appendToLiveCatalogAllowlist } from "./fileStores";

// ADR 0157: live-katalog-allowlisten som pipelinen legger nypubliserte oppskrifter til.

let baseDir: string;

beforeEach(async () => {
  baseDir = await mkdtemp(path.join(tmpdir(), "live-catalog-allowlist-"));
});

async function readAllowlist(): Promise<{ description?: string; recipeIds: string[] }> {
  return JSON.parse(await readFile(path.join(baseDir, "live-catalog-allowlist.json"), "utf8"));
}

describe("appendToLiveCatalogAllowlist", () => {
  it("oppretter fila med oppskrifts-id-en når den ikke finnes fra før", async () => {
    await appendToLiveCatalogAllowlist(baseDir, "recipe-havregrot");
    const allowlist = await readAllowlist();
    expect(allowlist.recipeIds).toEqual(["recipe-havregrot"]);
    expect(typeof allowlist.description).toBe("string");
  });

  it("er idempotent og holder listen sortert + deduplisert", async () => {
    await appendToLiveCatalogAllowlist(baseDir, "recipe-tzatziki");
    await appendToLiveCatalogAllowlist(baseDir, "recipe-gazpacho");
    await appendToLiveCatalogAllowlist(baseDir, "recipe-tzatziki"); // duplikat – no-op
    const allowlist = await readAllowlist();
    expect(allowlist.recipeIds).toEqual(["recipe-gazpacho", "recipe-tzatziki"]);
  });

  it("bevarer en eksisterende beskrivelse", async () => {
    await writeFile(
      path.join(baseDir, "live-catalog-allowlist.json"),
      `${JSON.stringify({ description: "Egen beskrivelse.", recipeIds: ["recipe-a"] }, null, 2)}\n`,
      "utf8",
    );
    await appendToLiveCatalogAllowlist(baseDir, "recipe-b");
    const allowlist = await readAllowlist();
    expect(allowlist.description).toBe("Egen beskrivelse.");
    expect(allowlist.recipeIds).toEqual(["recipe-a", "recipe-b"]);
  });
});

describe("oppskriftene i live-katalogen", () => {
  const pipelineDir = path.resolve(__dirname, "../../../../data/pipeline");

  it("har ingen linjer uten mengde der kilden oppgir en (#609)", async () => {
    const { recipeIds } = JSON.parse(
      await readFile(path.join(pipelineDir, "live-catalog-allowlist.json"), "utf8"),
    ) as { recipeIds: string[] };
    const lost: Record<string, string[]> = {};
    for (const recipeId of recipeIds) {
      const file = path.join(pipelineDir, "recipes", `${recipeId}.json`);
      const { recipe } = JSON.parse(await readFile(file, "utf8")) as { recipe: unknown };
      const lines = [...lostSourceQuantities(Recipe.parse(recipe).ingredients).values()];
      if (lines.length > 0) lost[recipeId] = lines;
    }
    expect(lost).toEqual({});
  });
});
