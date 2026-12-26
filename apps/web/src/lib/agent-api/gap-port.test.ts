import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  Ingredient,
  IngredientDisplayOverride,
  IngredientReviewDecision,
} from "@etisk-mat/domain";
import { SEED_BORROW_EXPANSION, type BorrowExpansion } from "@/data/ingredient-data-borrow";

vi.mock("server-only", () => ({}));

const state: {
  decisions: IngredientReviewDecision[] | null;
  borrows: BorrowExpansion | null;
  overrides: IngredientDisplayOverride[] | null;
} = { decisions: [], borrows: SEED_BORROW_EXPANSION, overrides: [] };

vi.mock("@/lib/supabase/ingredient-review", async (original) => ({
  ...(await original<object>()),
  loadIngredientReviewDecisionsStrict: async () => state.decisions,
}));
vi.mock("@/lib/supabase/ingredient-data-borrow", async (original) => ({
  ...(await original<object>()),
  loadBorrowExpansionStrict: async () => state.borrows,
}));
vi.mock("@/lib/supabase/ingredient-display-override", async (original) => ({
  ...(await original<object>()),
  loadIngredientDisplayOverridesStrict: async () => state.overrides,
}));

const { createWebGapPort } = await import("./gap-port");
const { loadPipelineReference } = await import("@/data/published-recipes");

/** Et utkast i en oppskrift på vei gjennom pipelinen, godkjent som ny ingrediens. */
const DRAFT = {
  id: "ing-testutkast",
  slug: "testutkast",
  canonicalName: "Testutkast",
  category: "grønnsak",
  status: "draft",
} as unknown as Ingredient;
const APPROVED = {
  ingredientId: DRAFT.id,
  decision: "approved_new",
} as IngredientReviewDecision;

describe("hullista agentkøen bygger på", () => {
  const reference = loadPipelineReference();
  beforeAll(() => {
    reference.pendingIngredientIds.push(DRAFT.id);
    reference.ingredientDrafts.push(DRAFT);
  });
  afterAll(() => {
    reference.pendingIngredientIds.pop();
    reference.ingredientDrafts.pop();
  });
  beforeEach(() => {
    state.decisions = [APPROVED];
    state.borrows = SEED_BORROW_EXPANSION;
    state.overrides = [];
  });

  const gapsForDraft = async () =>
    (await createWebGapPort().listOpenGaps())
      .filter((gap) => gap.ingredientId === DRAFT.id)
      .map((gap) => gap.dimension);

  it("har med hullene til en godkjent ny ingrediens", async () => {
    expect(await gapsForDraft()).toEqual(expect.arrayContaining(["nutrition", "environment"]));
  });

  // En halv liste ser ut som at hullene er borte, og da ville gyldige oppgaver blitt avbrutt.
  it.each(["decisions", "borrows", "overrides"] as const)(
    "feiler i stedet for å gi en halv liste når databasen ikke svarer (%s)",
    async (part) => {
      state[part] = null;
      await expect(createWebGapPort().listOpenGaps()).rejects.toThrow("kunne ikke leses");
    },
  );
});
