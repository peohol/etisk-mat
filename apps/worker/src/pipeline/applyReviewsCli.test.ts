import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IngredientReviewDecision } from "@etisk-mat/domain";
import { handleApplyReviews, type ReviewDecisionsPort } from "./applyReviewsCli";
import * as fileStores from "./fileStores";

// Ekte fil-lager, men skrivingen av oppskriftene kan settes til å feile én gang (avbrutt kjøring).
vi.mock("./fileStores", async (importOriginal) => {
  const original = await importOriginal<typeof fileStores>();
  return {
    ...original,
    saveWorkRecipe: vi.fn(original.saveWorkRecipe),
    updateImportedRecipe: vi.fn(original.updateImportedRecipe),
  };
});

/** Fake beslutnings-port: liste + konsumer, med logg over hva som ble slettet. */
function fakePort(
  initial: IngredientReviewDecision[],
): ReviewDecisionsPort & { deleted: string[] } {
  let current = [...initial];
  const deleted: string[] = [];
  return {
    deleted,
    list: async () => current,
    deleteByIngredient: async (id) => {
      const had = current.some((d) => d.ingredientId === id);
      current = current.filter((d) => d.ingredientId !== id);
      if (had) deleted.push(id);
      return had;
    },
  };
}

const TS = "2026-06-13T00:00:00.000Z";

let baseDir: string;

beforeEach(async () => {
  baseDir = await mkdtemp(path.join(tmpdir(), "apply-reviews-"));
});

async function writeJson(rel: string, value: unknown): Promise<void> {
  const file = path.join(baseDir, rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

const DRAFT = {
  id: "ing-rode-linser",
  canonicalName: "røde linser",
  slug: "rode-linser",
  category: "belgfrukt",
  evidenceIds: [],
  status: "draft",
  isExampleData: false,
  createdAt: TS,
  updatedAt: TS,
};

const IMPORTED_RECIPE = {
  recipe: {
    id: "recipe-linse",
    title: "Linsegryte",
    slug: "linsegryte",
    servings: 4,
    ingredients: [
      {
        ingredientId: "ing-rode-linser",
        displayQuantity: 200,
        displayUnit: "g",
        canonicalQuantity: 200,
        canonicalUnit: "g",
      },
    ],
    steps: ["Kok linsene."],
    source: { id: "srcmeta-1", sourceType: "manual_entry", title: "Kilde", retrievedAt: TS },
    createdAt: TS,
    updatedAt: TS,
  },
  sourceIngredientLines: ["200 g røde linser"],
  candidateId: "cand-1",
};

function matchDecision(): IngredientReviewDecision {
  return IngredientReviewDecision.parse({
    id: "11111111-1111-4111-8111-111111111111",
    ingredientId: "ing-rode-linser",
    decision: "matched_existing",
    matchedIngredientId: "ing-mvt-rode-linser", // ekte Matvaretabellen-id (gyldig match-mål)
    createdAt: TS,
    updatedAt: TS,
  });
}

describe("handleApplyReviews", () => {
  it("matched_existing: peker om oppskriften og sletter utkastet", async () => {
    await writeJson("ingredients/ing-rode-linser.json", DRAFT);
    await writeJson("recipes/recipe-linse.json", IMPORTED_RECIPE);

    const port = fakePort([matchDecision()]);
    const result = await handleApplyReviews(baseDir, { decisions: port });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("Slått sammen");

    // Vedtaket står: ellers kom samme ingrediens i køen på nytt.
    expect(port.deleted).toEqual([]);
    // Utkastet er fjernet.
    expect(existsSync(path.join(baseDir, "ingredients", "ing-rode-linser.json"))).toBe(false);
    // Oppskriftslinjen peker nå på match-målet.
    const saved = JSON.parse(
      await readFile(path.join(baseDir, "recipes", "recipe-linse.json"), "utf8"),
    ) as { recipe: { ingredients: { ingredientId: string }[] }; sourceIngredientLines: string[] };
    expect(saved.recipe.ingredients[0]?.ingredientId).toBe("ing-mvt-rode-linser");
    // Kilde-linjene er bevart.
    expect(saved.sourceIngredientLines).toEqual(["200 g røde linser"]);
  });

  it.each(["saveWorkRecipe", "updateImportedRecipe"] as const)(
    "peker om både utkastet og arbeidskopien når en kjøring avbrutt i %s gjentas",
    async (step) => {
      await writeJson("ingredients/ing-rode-linser.json", DRAFT);
      await writeJson("recipes/recipe-linse.json", IMPORTED_RECIPE);
      await writeJson("work/cand-1/recipe.json", IMPORTED_RECIPE.recipe);
      const port = fakePort([matchDecision()]);

      vi.mocked(fileStores[step]).mockRejectedValueOnce(new Error("avbrutt"));
      await expect(handleApplyReviews(baseDir, { decisions: port })).rejects.toThrow("avbrutt");
      expect((await handleApplyReviews(baseDir, { decisions: port })).ok).toBe(true);

      const work = await fileStores.loadWorkRecipe(baseDir, "cand-1");
      const [imported] = await fileStores.listImportedRecipes(baseDir);
      for (const recipe of [work, imported?.recipe]) {
        expect(recipe?.ingredients[0]?.ingredientId).toBe("ing-mvt-rode-linser");
      }
    },
  );

  it("--dry-run endrer ingenting", async () => {
    await writeJson("ingredients/ing-rode-linser.json", DRAFT);
    await writeJson("recipes/recipe-linse.json", IMPORTED_RECIPE);

    const port = fakePort([matchDecision()]);
    const result = await handleApplyReviews(baseDir, { dryRun: true, decisions: port });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("TØRRKJØRING");
    expect(port.deleted).toEqual([]); // tørrkjøring konsumerer ingen vedtak
    expect(existsSync(path.join(baseDir, "ingredients", "ing-rode-linser.json"))).toBe(true);
    const saved = JSON.parse(
      await readFile(path.join(baseDir, "recipes", "recipe-linse.json"), "utf8"),
    ) as { recipe: { ingredients: { ingredientId: string }[] } };
    expect(saved.recipe.ingredients[0]?.ingredientId).toBe("ing-rode-linser");
  });

  it("feil ved henting av beslutninger gir en tydelig melding (ikke krasj)", async () => {
    const result = await handleApplyReviews(baseDir, {
      decisions: {
        list: async () => {
          throw new Error("mangler nøkkel");
        },
        deleteByIngredient: async () => false,
      },
    });
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Kunne ikke hente review-beslutninger");
  });
});
