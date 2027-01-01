import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  Recipe,
  ReviewIssue,
  ReviewResolution,
  type RecipeOverride,
  type RecipeVisibilityChange,
} from "@etisk-mat/domain";

/*
 * Issue #601: redigering skal aldri lagres oppå et annet utgangspunkt enn det editoren ble bygget fra.
 * Lagringen kjøres her mot falske lagre, så vi ser nøyaktig hva som skrives (og at ingenting skrives
 * når utgangspunktet er endret).
 */

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/supabase/admin-auth", () => ({ assertAdminAction: async () => undefined }));
vi.mock("@/lib/supabase/server", () => ({
  getAuthenticatedUser: async () => ({ email: "redaktor@example.com" }),
}));

const store = {
  override: null as RecipeOverride | null,
  upserts: [] as RecipeOverride[],
  audits: [] as unknown[],
  submissions: [] as unknown[],
  visibilityChanges: [] as unknown[],
  visibilityAnswer: { ok: true, changed: true } as RecipeVisibilityChange | Error,
  published: [] as Recipe[],
  candidateRecipe: undefined as Recipe | undefined,
  issues: [] as ReviewIssue[],
  resolutions: [] as ReviewResolution[],
};

vi.mock("@/lib/supabase/recipe-override", () => ({
  getRecipeOverrideRepository: () => ({
    findByRecipeId: async () => store.override,
    upsert: async (override: RecipeOverride) => {
      store.upserts.push(override);
    },
  }),
}));
vi.mock("@/lib/supabase/recipe-override-audit", () => ({
  getRecipeOverrideAuditRepository: () => ({
    append: async (entry: unknown) => {
      store.audits.push(entry);
    },
  }),
  loadOverrideAuditForRecipe: async () => [],
}));
vi.mock("@/lib/supabase/recipe-submission", () => ({
  getRecipeSubmissionRepository: () => ({
    create: async (submission: unknown) => {
      store.submissions.push(submission);
    },
  }),
}));
vi.mock("@/lib/supabase/recipe-admin-state", () => ({
  getRecipeAdminStateRepository: () => ({
    change: async (change: unknown) => {
      store.visibilityChanges.push(change);
      if (store.visibilityAnswer instanceof Error) throw store.visibilityAnswer;
      return store.visibilityAnswer;
    },
  }),
}));
vi.mock("@/lib/supabase/ingredient-substitution", () => ({
  getIngredientSubstitutionRepository: () => null,
  loadSubstitutionsForRecipe: async () => [],
}));
vi.mock("@/lib/recipe-data", () => ({ publishedRecipes: async () => store.published }));
vi.mock("@/data/recipe-review", () => ({ loadCandidateRecipe: () => store.candidateRecipe }));
vi.mock("@/data/review-issue", () => ({ loadReviewIssuesForCandidate: () => store.issues }));
vi.mock("@/lib/supabase/review-resolution", () => ({
  loadReviewResolutions: async () => store.resolutions,
}));
// Stegene er ikke det som testes her: oppskriftene har ingen strukturerte steg, og de utledede
// stegene holdes faste og tomme, likt for editoren og lagringen.
vi.mock("@/lib/guided-steps", () => ({
  resolveGuidedSteps: (recipe: Recipe) => recipe.structuredSteps ?? [],
}));

const { saveRecipeAdminEdits, setRecipeVisibilityAction } = await import("./admin-actions");
const { candidateRecipeAsItWillBe, recipeEditFingerprint, STALE_RECIPE_EDIT_MESSAGE } =
  await import("@/data/recipe-edit-baseline");

const TS = "2026-12-01T00:00:00.000Z";

function makeRecipe(ingredientIds: string[]): Recipe {
  return Recipe.parse({
    id: "recipe-test",
    title: "Testrett",
    slug: "testrett",
    servings: 2,
    ingredients: ingredientIds.map((ingredientId) => ({
      ingredientId,
      optional: false,
      unspecifiedQuantity: true,
    })),
    equipment: ["Kjele"],
    steps: ["Kok alt."],
    source: {
      id: "srcmeta-test",
      sourceRecordId: "src-test",
      sourceType: "manual_entry",
      title: "Testkilde",
      retrievedAt: TS,
    },
    isExampleData: false,
    createdAt: TS,
    updatedAt: TS,
  });
}

/** Fingeravtrykket editoren ville fått for denne oppskriften. */
const fingerprint = (recipe: Recipe) => recipeEditFingerprint(recipe, recipe.structuredSteps ?? []);

/** Lagring som bare endrer notatet på én linje (posisjon i editorens liste). */
function notePayload(recipe: Recipe, position: number, note: string, baseFingerprint: string) {
  return {
    recipeId: recipe.id,
    slug: recipe.slug,
    baseFingerprint,
    lines: recipe.ingredients.map((_, index) => ({
      position: index,
      ...(index === position ? { note } : {}),
    })),
    additions: [],
    newIngredients: [],
  };
}

beforeEach(() => {
  store.override = null;
  store.upserts.length = 0;
  store.audits.length = 0;
  store.submissions.length = 0;
  store.visibilityChanges.length = 0;
  store.visibilityAnswer = { ok: true, changed: true };
  store.published = [];
  store.candidateRecipe = undefined;
  store.issues = [];
  store.resolutions = [];
});

describe("saveRecipeAdminEdits – publisert oppskrift", () => {
  it("lagrer som før når oppskriften er uendret siden editoren ble åpnet", async () => {
    const recipe = makeRecipe(["ing-a", "ing-b", "ing-c"]);
    store.published = [recipe];

    const result = await saveRecipeAdminEdits(
      notePayload(recipe, 1, "finhakket", fingerprint(recipe)),
    );

    expect(result).toEqual({ ok: true, outcome: "saved" });
    expect(store.upserts).toHaveLength(1);
    expect(store.upserts[0]!.ingredients.map((line) => [line.ingredientId, line.note])).toEqual([
      ["ing-a", undefined],
      ["ing-b", "finhakket"],
      ["ing-c", undefined],
    ]);
    expect(store.audits).toHaveLength(1);
  });

  it("avviser når oppskriften er endret i mellomtiden: ingen skriving, ingen audit-rad", async () => {
    const opened = makeRecipe(["ing-a", "ing-b", "ing-c"]);
    // En annen redigering har fjernet første linje etter at editoren ble åpnet.
    store.published = [makeRecipe(["ing-b", "ing-c"])];

    const result = await saveRecipeAdminEdits(
      notePayload(opened, 1, "finhakket", fingerprint(opened)),
    );

    expect(result).toEqual({ ok: false, error: STALE_RECIPE_EDIT_MESSAGE });
    expect(store.upserts).toHaveLength(0);
    expect(store.audits).toHaveLength(0);
  });

  it("avviser også ny ingrediens-sporet på et endret utgangspunkt (ingen innsending, ingen skjuling)", async () => {
    const opened = makeRecipe(["ing-a", "ing-b"]);
    store.published = [{ ...opened, title: "Nytt navn fra en annen redigering" }];

    const result = await saveRecipeAdminEdits({
      ...notePayload(opened, 0, "", fingerprint(opened)),
      newIngredients: [{ name: "Sumak" }],
    });

    expect(result).toEqual({ ok: false, error: STALE_RECIPE_EDIT_MESSAGE });
    expect(store.submissions).toHaveLength(0);
    expect(store.visibilityChanges).toHaveLength(0);
  });

  it("avviser en lagring uten gyldig fingeravtrykk", async () => {
    const recipe = makeRecipe(["ing-a"]);
    store.published = [recipe];

    const result = await saveRecipeAdminEdits(notePayload(recipe, 0, "grovt", ""));

    expect(result).toEqual({ ok: false, error: STALE_RECIPE_EDIT_MESSAGE });
    expect(store.upserts).toHaveLength(0);
  });
});

describe("saveRecipeAdminEdits – kandidat med ventende «fjern linje»-løsning", () => {
  const fileRecipe = makeRecipe(["ing-a", "ing-b", "ing-c"]);
  const removeIssue = ReviewIssue.parse({
    id: "issue-cand-1-optional_ingredient-line0",
    kind: "optional_ingredient",
    severity: "blocker",
    subjectType: "recipe_line",
    candidateId: "cand-1",
    ingredientId: "ing-a",
    linePosition: 0,
    explanation: "Valgfri ingrediens.",
    detectedAt: TS,
  });
  const removeResolution = ReviewResolution.parse({
    id: "res-1",
    issueId: removeIssue.id,
    action: "remove",
    createdAt: TS,
    updatedAt: TS,
  });

  beforeEach(() => {
    store.candidateRecipe = fileRecipe;
    store.issues = [removeIssue];
    store.resolutions = [removeResolution];
  });

  /** Oppskriften editoren på vurderingssiden bygges fra (samme funksjon som siden bruker). */
  const editorBase = () =>
    candidateRecipeAsItWillBe({
      fileRecipe,
      issues: [removeIssue],
      resolutions: [removeResolution],
      override: null,
      now: TS,
    }).recipe;

  it("endrer riktig linje: posisjonene gjelder oppskriften med løsningen planlagt inn", async () => {
    const base = editorBase();
    expect(base.ingredients.map((line) => line.ingredientId)).toEqual(["ing-b", "ing-c"]);

    // Admin endrer notatet på første linje i editoren, som er «ing-b».
    const result = await saveRecipeAdminEdits({
      ...notePayload(base, 0, "i skiver", fingerprint(base)),
      candidateId: "cand-1",
    });

    expect(result).toEqual({ ok: true, outcome: "saved" });
    expect(store.upserts).toHaveLength(1);
    expect(store.upserts[0]!.ingredients.map((line) => [line.ingredientId, line.note])).toEqual([
      ["ing-b", "i skiver"],
      ["ing-c", undefined],
    ]);
  });

  it("avviser når løsningen kom etter at editoren ble åpnet (aldri feil linje)", async () => {
    // Editoren ble åpnet før løsningen ble lagret: den viste alle tre linjene.
    const result = await saveRecipeAdminEdits({
      ...notePayload(fileRecipe, 0, "i skiver", fingerprint(fileRecipe)),
      candidateId: "cand-1",
    });

    expect(result).toEqual({ ok: false, error: STALE_RECIPE_EDIT_MESSAGE });
    expect(store.upserts).toHaveLength(0);
    expect(store.audits).toHaveLength(0);
  });
});

describe("recipeEditFingerprint", () => {
  it("er likt for samme innhold og endres når et redigerbart felt endres", () => {
    const recipe = makeRecipe(["ing-a", "ing-b"]);
    expect(fingerprint(Recipe.parse(JSON.parse(JSON.stringify(recipe))))).toBe(fingerprint(recipe));
    expect(fingerprint({ ...recipe, servings: 3 })).not.toBe(fingerprint(recipe));
    expect(fingerprint({ ...recipe, equipment: ["Panne"] })).not.toBe(fingerprint(recipe));
    expect(fingerprint({ ...recipe, description: "Ny" })).not.toBe(fingerprint(recipe));
  });

  it("ignorerer felt editoren ikke redigerer (som tidsstempel)", () => {
    const recipe = makeRecipe(["ing-a"]);
    expect(fingerprint({ ...recipe, updatedAt: "2026-12-13T00:00:00.000Z" })).toBe(
      fingerprint(recipe),
    );
  });
});

describe("setRecipeVisibilityAction (#612)", () => {
  it("sender handlingen videre med hvem som gjorde den", async () => {
    expect(await setRecipeVisibilityAction({ slug: " testrett ", action: "hide" })).toEqual({
      ok: true,
    });
    expect(store.visibilityChanges).toEqual([
      { slug: "testrett", action: "hide", actor: "redaktor@example.com", note: undefined },
    ]);
  });

  it("sier fra når oppskriften er slettet permanent, og når lagringen svikter", async () => {
    store.visibilityAnswer = { ok: false, code: "deleted" };
    expect(
      await setRecipeVisibilityAction({ slug: "testrett", action: "restore", hiddenAt: TS }),
    ).toMatchObject({
      ok: false,
      error: expect.stringContaining("slettet permanent"),
    });
    store.visibilityAnswer = new Error("nede");
    expect(await setRecipeVisibilityAction({ slug: "testrett", action: "hide" })).toMatchObject({
      ok: false,
      error: expect.stringContaining("Prøv igjen"),
    });
  });
});
