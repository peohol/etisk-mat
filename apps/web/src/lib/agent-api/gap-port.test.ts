import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  EvidenceItem,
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

const stored: { evidence: EvidenceItem[] } = { evidence: [] };
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/supabase/ingredient-admin-evidence", async (original) => ({
  ...(await original<object>()),
  getIngredientAdminEvidenceRepository: () => ({
    list: async () => stored.evidence,
    replaceFor: async (_id: string, _dimension: string, items: EvidenceItem[]) => {
      stored.evidence = items;
    },
  }),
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

  const fillEnvironment = () =>
    createWebGapPort().fillGap({
      ingredientId: DRAFT.id,
      dimension: "environment",
      lookupKey: "Other Vegetables+agb:20059",
      rationale: "Bladgrønnsak uten egen kategori.",
      filledBy: "test",
    });

  it("lagrer også økotoksisitet og avskogingsrisiko når miljøhullet fylles (#801)", async () => {
    stored.evidence = [];
    expect(await fillEnvironment()).toMatchObject({ ok: true, stored: 7 });
    expect(stored.evidence.map((item) => item.valueUnit)).toEqual(
      expect.arrayContaining(["kg_co2e", "ctue_ecotox", "biodiversity_risk"]),
    );
    // Et eldre agentvalg kan erstattes, men aldri tall en redaktør har lagt inn.
    expect(await fillEnvironment()).toMatchObject({ ok: true });
    const edited = stored.evidence.map((item) => ({ ...item, notes: "Lagt inn av redaktør." }));
    stored.evidence = edited;
    expect(await fillEnvironment()).toMatchObject({ ok: false, code: "ineligible" });
    expect(stored.evidence).toBe(edited);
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
