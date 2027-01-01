import { describe, expect, it, vi } from "vitest";
import { gapDimensionKey, IngredientReviewDecision, Recipe } from "@etisk-mat/domain";
import type { IngredientGap } from "./ingredient-gaps";

vi.mock("server-only", () => ({}));

let candidateRecipe: Recipe | undefined;
const closedKeys = new Set(["ing-sterk-chilisaus::nutrition", "ing-sterk-chilisaus::environment"]);
vi.mock("@/data/recipe-review", async (original) => ({
  ...(await original<object>()),
  loadCandidateRecipe: () => candidateRecipe,
}));
vi.mock("@/data/pipeline-admin", async (original) => ({
  ...(await original<object>()),
  loadPipelineAdminData: () => ({ candidates: [{ id: "kandidat", status: "published" }] }),
}));
vi.mock("@/lib/supabase/gap-not-applicable", () => ({ loadClosedGapKeys: async () => closedKeys }));

const {
  loadRecipeDataGapsByCandidate,
  loadRecipeDataGapsByRecipe,
  loadReopenedGaps,
  resumeStatus,
} = await import("./recipe-readiness");
const isReadyToResume = (...args: Parameters<typeof resumeStatus>) => resumeStatus(...args).ready;

const TS = "2026-12-26T06:30:00.000Z";
const line = (ingredientId: string, grams: number) => ({
  ingredientId,
  displayQuantity: grams,
  displayUnit: "g",
  canonicalQuantity: grams,
  canonicalUnit: "g",
});
const recipe = Recipe.parse({
  id: "recipe-test",
  title: "Test",
  slug: "test",
  servings: 2,
  ingredients: [
    line("ing-melk", 200),
    line("ing-lonnesirup", 30),
    { ingredientId: "ing-bacon", unspecifiedQuantity: true, note: "til servering" },
  ],
  steps: ["Bland."],
  source: { id: "srcm-x", sourceType: "other", title: "Test", retrievedAt: TS },
  createdAt: TS,
  updatedAt: TS,
});

const coverage = (extra: Partial<Parameters<typeof isReadyToResume>[2]> = {}) => ({
  measuredIds: new Set(["ing-melk", "ing-lonnesirup"]),
  gapKeys: new Set<string>(),
  closedKeysIn: () => new Set<string>(),
  decisions: [],
  ...extra,
});
const nutritionGap = new Set([gapDimensionKey("ing-lonnesirup", "nutrition")]);
const allWeighed = () => [];
/** Ingen av ingrediensene i lista har beregnbar vekt. */
const withoutWeight =
  (...ids: string[]) =>
  (measured: Recipe) =>
    measured.ingredients.filter((item) => ids.includes(item.ingredientId));

describe("isReadyToResume", () => {
  it("er klar når alle linjer med mengde har næring", () => {
    expect(isReadyToResume(recipe, allWeighed, coverage())).toBe(true);
  });

  it("venter mens et næringshull står åpent, og går videre når det er «ikke aktuelt»", () => {
    expect(isReadyToResume(recipe, allWeighed, coverage({ gapKeys: nutritionGap }))).toBe(false);
    expect(
      isReadyToResume(
        recipe,
        allWeighed,
        coverage({ gapKeys: nutritionGap, closedKeysIn: () => nutritionGap }),
      ),
    ).toBe(true);
  });

  it("venter på et utkast som ikke er vurdert ennå (det er ikke målt)", () => {
    expect(
      isReadyToResume(recipe, allWeighed, coverage({ measuredIds: new Set(["ing-melk"]) })),
    ).toBe(false);
  });

  it("måler et sammenslått utkast på ingrediensen det ble slått sammen med", () => {
    const decisions = [
      IngredientReviewDecision.parse({
        id: "11111111-1111-4111-8111-111111111111",
        ingredientId: "ing-lonnesirup",
        decision: "matched_existing",
        matchedIngredientId: "ing-sirup",
        createdAt: TS,
        updatedAt: TS,
      }),
    ];
    const measuredIds = new Set(["ing-melk", "ing-sirup"]);
    expect(isReadyToResume(recipe, allWeighed, coverage({ measuredIds, decisions }))).toBe(true);
    // Også vekten: at utkastet mangler vekt, betyr ingenting når målet har den, og omvendt.
    const ready = (...ids: string[]) =>
      isReadyToResume(
        recipe,
        withoutWeight("ing-melk", ...ids),
        coverage({ measuredIds, decisions }),
      );
    expect(ready("ing-lonnesirup")).toBe(true);
    expect(ready("ing-sirup")).toBe(false);
  });

  it("er ikke klar når ingen linje har beregnbar vekt", () => {
    expect(isReadyToResume(recipe, withoutWeight("ing-melk", "ing-lonnesirup"), coverage())).toBe(
      false,
    );
  });

  it("sier hva oppskriften mangler når den fortsatt holdes tilbake", () => {
    expect(resumeStatus(recipe, allWeighed, coverage({ gapKeys: nutritionGap })).missing).toEqual([
      { ingredientId: "ing-lonnesirup", lacks: "nutrition" },
    ]);
    // Uten en eneste linje med vekt kan ingenting skåres, og da er det vekten som mangler.
    expect(
      resumeStatus(recipe, withoutWeight("ing-melk", "ing-lonnesirup"), coverage()).missing,
    ).toEqual([
      { ingredientId: "ing-melk", lacks: "weight" },
      { ingredientId: "ing-lonnesirup", lacks: "weight" },
    ]);
    // Mangler bare én linje vekt, holder den ikke igjen.
    expect(resumeStatus(recipe, withoutWeight("ing-lonnesirup"), coverage())).toEqual({
      ready: true,
      missing: [],
    });
  });
});

describe("en saus der næring er «ikke aktuelt» i smaksmengder (#938)", () => {
  const id = "ing-sterk-chilisaus";
  const gap: IngredientGap = {
    ingredientId: id,
    slug: "sterk-chilisaus",
    name: "Sterk chilisaus",
    category: "sauser_smakstilsetninger",
    missing: ["nutrition", "environment"],
  };
  const withSauce = (over: object) =>
    Recipe.parse({
      ...recipe,
      ingredients: [line("ing-melk", 200), { ingredientId: id, ...over }],
    });
  const ml = (quantity: number) => ({
    displayQuantity: quantity,
    displayUnit: "ml",
    canonicalQuantity: quantity,
    canonicalUnit: "ml",
  });
  const gapsFor = async (over: object) => {
    candidateRecipe = withSauce(over);
    const state = { all: [gap], closedKeys, open: [] };
    return (await loadRecipeDataGapsByCandidate(["kandidat"], state)).get("kandidat");
  };

  it("5 ml og «etter smak» er avklart, men 50 ml er et åpent næringshull", async () => {
    const sauceGaps = async (over: object) =>
      (await gapsFor(over))!.filter(
        ({ dimension }) => dimension !== "weight" && dimension !== "servings",
      );
    expect(await sauceGaps(ml(5))).toEqual([]);
    expect(await sauceGaps({ unspecifiedQuantity: true, unspecifiedAccepted: true })).toEqual([]);
    expect(await sauceGaps(ml(50))).toEqual([
      {
        ingredientId: id,
        name: "Sterk chilisaus (mer enn 1 ss i oppskriften)",
        dimension: "nutrition",
      },
    ]);
  });

  it("agentene får vite hvilke oppskrifter som trenger næringen", async () => {
    candidateRecipe = withSauce(ml(5));
    expect([...(await loadReopenedGaps([gap]))]).toEqual([]);
    candidateRecipe = withSauce(ml(50));
    expect([...(await loadReopenedGaps([gap]))]).toEqual([[`${id}::nutrition`, ["Test"]]]);
    // Er næringen fylt, finnes ikke hullet lenger.
    expect([...(await loadReopenedGaps([{ ...gap, missing: ["environment"] }]))]).toEqual([]);
  });
});

describe("loadRecipeDataGapsByRecipe (#742)", () => {
  it("måler det samme som «Gjør synlig», og utelater en oppskrift som ikke finnes", async () => {
    const { pipelineRecipesById } = await import("./pipeline-recipes");
    const id = "recipe-speilegg";
    candidateRecipe = pipelineRecipesById().get(id);
    const forButton = (await loadRecipeDataGapsByCandidate(["kandidat"])).get("kandidat");
    expect(forButton).not.toHaveLength(0);

    const forSeed = await loadRecipeDataGapsByRecipe([id, "recipe-finnes-ikke"]);
    expect([...forSeed]).toEqual([[id, forButton]]);
  });
});
