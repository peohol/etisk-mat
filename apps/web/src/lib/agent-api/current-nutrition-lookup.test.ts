import { beforeEach, describe, expect, it, vi } from "vitest";
import { NUTRITION_UNAVAILABLE } from "@etisk-mat/agent-api";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { SEED_BORROW_EXPANSION, type BorrowExpansion } from "@/data/ingredient-data-borrow";
import { resolveIngredientStorageId } from "@/data/ingredient-id-bridge";

vi.mock("server-only", () => ({}));

const state: {
  expansion: BorrowExpansion | null;
  snapshots: Array<{ ingredientId: string; foodId: string; foodName: string }> | null;
} = { expansion: null, snapshots: null };

vi.mock("@/lib/supabase/ingredient-data-borrow", () => ({
  loadBorrowExpansionStrict: async () => state.expansion,
}));
vi.mock("@/lib/supabase/ingredient-nutrition-snapshots", () => ({
  loadCurrentNutritionSnapshotsStrict: async () => state.snapshots,
}));

const { currentNutritionFor } = await import("./current-nutrition");

describe("currentNutritionFor (get_ingredient for kontrolløren)", () => {
  beforeEach(() => {
    state.expansion = SEED_BORROW_EXPANSION;
    state.snapshots = [];
  });

  it("finner korpusets tall via database-id-en, også for ingredienser utenfor hull-katalogen", async () => {
    const corpus = matvaretabellenImport.ingredients[0]!;
    const result = await currentNutritionFor({
      id: resolveIngredientStorageId(corpus.id),
      slug: "annen-slug-som-ikke-finnes",
    });
    expect(result).toMatchObject({ origin: "korpus" });
  });

  it("skiller lesefeil fra «har ikke næring»", async () => {
    const unknown = { id: "8c1e5a9e-0000-4000-8000-000000000000", slug: "finnes-ikke" };
    expect(await currentNutritionFor(unknown)).toBeNull();
    state.snapshots = null;
    expect(await currentNutritionFor(unknown)).toEqual(NUTRITION_UNAVAILABLE);
    state.snapshots = [];
    state.expansion = null;
    expect(await currentNutritionFor(unknown)).toEqual(NUTRITION_UNAVAILABLE);
  });
});
